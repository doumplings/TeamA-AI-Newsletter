# written by: Derek Oum
# tested by: Sokhom Sidhisakdeh Chhin
# debugged by: Paulen Chhun
"""Personal importance (Equation 6.4): what is important to one subscriber is not always
important to another.

    Personal score = importance score                          (Equation 6.1, the same for everyone)
                   + the subscriber's adjustment for each topic (scoring rule) the story matched
                   + the points of each of the subscriber's watch words found in the story

kept between 0 and 100 and turned into a level with the same cutoffs (Section 6.3.2).
Each topic and each watch word counts once per story. A subscriber with no priorities,
or none that apply to a story, gets exactly the story's own score and level.

The classifier scores a story once; the Dispatcher applies Equation 6.4 for each
subscriber who may receive it, and the Web API uses it to show "for you" levels.
"""
import re
from dataclasses import dataclass, field

from sqlalchemy import select

from models import ImportanceLevel, PriorityRepository, RuleMatch, ScoringRule
from .service import level_for

LEVEL_RANK = {ImportanceLevel.low: 0, ImportanceLevel.medium: 1, ImportanceLevel.high: 2}
TOPIC_LIMIT = 40          # an adjustment is between -40 and +40 points
WORD_POINTS_LIMIT = 50    # a watch word is worth between -50 and +50 points
MAX_WATCH_WORDS = 20
# Letters, digits and a few joiners ("GPT-5", "Llama 4", "C#"); 2 to 40 characters.
WORD_SHAPE = re.compile(r"^[\w][\w .+#&'/-]{0,38}[\w+#]$")


def word_pattern(word):
    """Whole-word, case-insensitive match; a space matches any run of spaces.

    Look-arounds instead of \\b, so a word ending in "+" or "#" still matches whole.
    """
    escaped = re.escape(" ".join(word.split())).replace(r"\ ", r"\s+")
    return re.compile(rf"(?<!\w){escaped}(?!\w)", re.IGNORECASE)


@dataclass(frozen=True)
class Priorities:
    """One subscriber's priorities, ready to apply."""

    topics: dict = field(default_factory=dict)  # rule_id -> adjustment
    words: tuple = ()                            # (word, points, compiled pattern)

    @classmethod
    def build(cls, topics=None, words=()):
        return cls(dict(topics or {}), tuple((w, p, word_pattern(w)) for w, p in words))

    def __bool__(self):
        return bool(self.topics or self.words)


@dataclass
class PersonalScore:
    score: int
    level: ImportanceLevel
    notes: list = field(default_factory=list)  # [{"kind": "topic"|"word", "label": str, "points": int}]


def personal_score(item, matched_rules, priorities):
    """Equation 6.4 for one subscriber.

    ``item`` has ``importance_score``, ``importance_level``, ``title``, ``summary`` and
    ``body``; ``matched_rules`` maps each rule the story matched to its name.
    """
    base = int(item.importance_score or 0)
    if not priorities:
        return PersonalScore(base, item.importance_level)
    notes = []
    for rule_id, name in matched_rules.items():
        adjustment = priorities.topics.get(rule_id)
        if adjustment:
            notes.append({"kind": "topic", "label": name, "points": adjustment})
    text = " ".join(part for part in (item.title, item.summary, item.body) if part)
    for word, points, pattern in priorities.words:
        if pattern.search(text):
            notes.append({"kind": "word", "label": word, "points": points})
    if not notes:
        return PersonalScore(base, item.importance_level)
    total = max(0, min(100, base + sum(n["points"] for n in notes)))
    return PersonalScore(total, level_for(total), notes)


def reaches(level, threshold):
    """True when a story at ``level`` is at or above a subscriber's ``threshold``."""
    return LEVEL_RANK[ImportanceLevel(level)] >= LEVEL_RANK[ImportanceLevel(threshold)]


def load_priorities(db, user_ids):
    """``{user_id: Priorities}`` for the given subscribers; those without any are left out."""
    repository = PriorityRepository(db)
    topics, words = repository.topics(user_ids), repository.watch_words(user_ids)
    return {u: Priorities.build(topics.get(u), words.get(u, ())) for u in set(topics) | set(words)}


def matched_rules(db, item_ids):
    """``{item_id: {rule_id: rule name}}``: the topics each story matched (from ``rule_matches``)."""
    result = {item_id: {} for item_id in item_ids}
    stmt = (select(RuleMatch.item_id, RuleMatch.rule_id, ScoringRule.name)
            .join(ScoringRule, ScoringRule.rule_id == RuleMatch.rule_id)
            .where(RuleMatch.item_id.in_(item_ids)))
    for item_id, rule_id, name in db.execute(stmt):
        result[item_id][rule_id] = name
    return result

# written by: Derek Oum, Sokhom Sidhisakdeh Chhin
# tested by: Likheng Yeo
# debugged by: Kim Seng Srun
"""The keyword categories of the importance score (Report 2, Table 6-6b).

Rules live in the ``scoring_rules`` table so they can be tuned or switched off
without a code change (Section 6.3.5). This list only fills an empty table.
"""
import re

from sqlalchemy import update
from sqlalchemy.dialects.postgresql import insert

from models import ScoringRule

# (code, name, words or phrases that trigger it, keyword points)
# The table gives example words; the other forms of the same words are listed too,
# so "OpenAI releases GPT-6" (the report's own example in Section 6.3.3) counts as a release.
K1_WORDS_V1 = ["release", "releases", "released", "releasing", "launch", "launches", "launched", "launching",
               "introducing", "introduces", "unveils", "unveiled", "unveiling"]

DEFAULT_RULES = [
    # "generally available" was added after the Report 3 trial (Table 41): a model reaching
    # general availability scored Low because none of the release words appeared.
    ("K1", "New model release", K1_WORDS_V1 + ["generally available", "general availability"], 40),
    ("K2", "Model shutdown or breaking API change",
     ["deprecate", "deprecates", "deprecated", "deprecating", "deprecation", "retire", "retires", "retired",
      "retiring", "shut down", "shuts down", "shutting down", "shutdown", "breaking change", "breaking changes"], 40),
    ("K3", "Price change", ["price", "prices", "pricing"], 20),
    ("K4", "Funding or acquisition",
     ["funding", "raises", "raised", "acquires", "acquired", "acquiring", "acquisition", "acquisitions"], 20),
    ("K5", "Law or regulation",
     ["regulation", "regulations", "law", "laws", "executive order", "executive orders", "ai act"], 20),
    # Negative on purpose: routine posts the customer does not want to be notified about.
    ("K6", "Event, webinar or hiring post", ["meetup", "meetups", "webinar", "webinars", "join us", "hiring"], -20),
]


def words_pattern(words):
    """One whole-word pattern for a rule's word list: "law" matches "new AI law", not "lawsuit"."""
    return r"\b(?:" + "|".join(re.escape(w).replace(r"\ ", r"\s+") for w in words) + r")\b"


# Earlier default word lists. A rule still holding one of these patterns was never tuned
# by hand, so seed_rules moves it to the current default; a hand-edited rule is left alone.
PREVIOUS_DEFAULTS = {"K1": [K1_WORDS_V1]}


def seed_rules(factory):
    """Insert missing default rules and upgrade untouched old defaults; return how many were upgraded."""
    upgraded = 0
    with factory.begin() as db:
        for code, name, words, weight in DEFAULT_RULES:
            db.execute(
                insert(ScoringRule)
                .values(code=code, name=name, pattern=words_pattern(words), weight=weight)
                .on_conflict_do_nothing(index_elements=[ScoringRule.code])
            )
            old_patterns = [words_pattern(old) for old in PREVIOUS_DEFAULTS.get(code, [])]
            if old_patterns:
                upgraded += db.execute(
                    update(ScoringRule)
                    .where(ScoringRule.code == code, ScoringRule.pattern.in_(old_patterns))
                    .values(pattern=words_pattern(words))
                ).rowcount
    return upgraded

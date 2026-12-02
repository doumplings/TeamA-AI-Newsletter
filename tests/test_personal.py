# written by: Derek Oum, Sokhom Sidhisakdeh Chhin
# tested by: Paulen Chhun
# debugged by: Kim Seng Srun
"""Personal importance, Equation 6.4 (classifier/personal.py). UT-38 to UT-41, added in Report 3.

What is important to one subscriber is not always important to another: the same story
can be High for a subscriber who watches its product and Medium for everyone else.
"""
from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace

from sqlalchemy import select

from classifier import seed_rules
from classifier.personal import Priorities, personal_score, reaches
from models import Delivery, ImportanceLevel, PriorityRepository, RuleMatch, ScoringRule
from notifier import Dispatcher
from app.adapters import ChannelAdapter, SendResult

PRICING, EVENTS = 3, 6  # rule ids, as the tests below define them


def story(title, score, level, summary=None):
    return SimpleNamespace(title=title, summary=summary, body=None,
                           importance_score=Decimal(score), importance_level=ImportanceLevel(level))


def test_ut38_topic_preferences_move_a_story_up_or_down_for_one_subscriber():
    pricing_story = story("Acme cuts prices for its API", 50, "medium")
    topics = {PRICING: "Price change"}
    cares = personal_score(pricing_story, topics, Priorities.build({PRICING: 20}))
    assert (cares.score, cares.level) == (70, ImportanceLevel.high)
    assert cares.notes == [{"kind": "topic", "label": "Price change", "points": 20}]
    does_not = personal_score(pricing_story, topics, Priorities.build({PRICING: -20}))
    assert (does_not.score, does_not.level) == (30, ImportanceLevel.low)
    # A preference for a topic the story did not match changes nothing.
    other = personal_score(pricing_story, topics, Priorities.build({EVENTS: 40}))
    assert (other.score, other.level, other.notes) == (50, ImportanceLevel.medium, [])


def test_ut39_watch_words_match_whole_words_once_in_title_or_summary():
    priorities = Priorities.build(words=[("Orion", 25), ("Llama 4", 25), ("GPT", -30)])
    hit = personal_score(story("Orion API adds batch pricing", 50, "medium", summary="Orion, again: orion."),
                         {}, priorities)
    assert (hit.score, hit.level) == (75, ImportanceLevel.high)  # counted once
    assert [n["label"] for n in hit.notes] == ["Orion"]
    in_summary = personal_score(story("Model news", 40, "medium", summary="Meta ships Llama   4 today"), {}, priorities)
    assert in_summary.score == 65
    # "Orionid" is not "Orion"; "GPT-5" does contain the whole word "GPT".
    assert personal_score(story("Orionid meteor shower", 40, "medium"), {}, priorities).notes == []
    assert personal_score(story("GPT-5 released", 70, "high"), {}, priorities).score == 40


def test_ut40_personal_score_is_kept_between_0_and_100_and_no_priorities_change_nothing():
    big = personal_score(story("Orion launches", 90, "high"), {1: "New model release"},
                         Priorities.build({1: 40}, [("Orion", 50)]))
    assert big.score == 100 and len(big.notes) == 2
    low = personal_score(story("Orion meetup", 10, "low"), {}, Priorities.build(words=[("Orion", -50)]))
    assert (low.score, low.level) == (0, ImportanceLevel.low)
    # With no priorities the stored level is kept as it is, even if cutoffs were tuned.
    same = personal_score(story("Anything", 65, "high"), {}, Priorities.build())
    assert (same.score, same.level, same.notes) == (65, ImportanceLevel.high, [])
    assert reaches("high", "medium") and reaches("medium", "medium") and not reaches("low", "medium")


class Recorder(ChannelAdapter):
    def __init__(self):
        self.sent = []

    def send(self, contact, message):
        self.sent.append((contact, message))
        return SendResult(True)


def test_ut41_dispatch_uses_each_subscribers_personal_level_and_records_why(factory, make):
    seed_rules(factory)
    with factory() as db:
        pricing = db.scalar(select(ScoringRule.rule_id).where(ScoringRule.code == "K3"))
    source = make.source()
    watcher, pricer, plain, uninterested = (make.subscriber(ImportanceLevel.high) for _ in range(4))
    channels = {u: make.channel(u) for u in (watcher, pricer, plain, uninterested)}
    with factory.begin() as db:
        repository = PriorityRepository(db)
        repository.replace(watcher, {}, [("Orion", 25)])
        repository.replace(pricer, {pricing: 20}, [])
        repository.replace(uninterested, {pricing: -20}, [("meetup", -30)])
    # A Medium story (50): official source 30 + K3 pricing 20.
    item = make.item(source, "Orion API adds batch pricing", importance_score=Decimal(50),
                     importance_level=ImportanceLevel.medium, classified_at=datetime.now(timezone.utc))
    with factory.begin() as db:
        db.add(RuleMatch(item_id=item, rule_id=pricing, field="title", contribution=Decimal(20)))

    fake = Recorder()
    d = Dispatcher(factory, adapter_for=lambda _t: fake, decrypt=lambda data: bytes(data).decode())
    assert d.dispatch_pending()["deliveries_queued"] == 2   # Medium for most, High for these two
    with factory() as db:
        rows = {r.channel_id: r for r in db.scalars(select(Delivery))}
    assert set(rows) == {channels[watcher], channels[pricer]}
    assert rows[channels[watcher]].personal_score == 75
    assert rows[channels[watcher]].personal_notes == [{"kind": "word", "label": "Orion", "points": 25}]
    assert rows[channels[pricer]].personal_score == 70

    d.send_due()
    texts = sorted(message.text for _, message in fake.sent)
    assert all(t.startswith("High importance for you (medium for everyone else)") for t in texts)
    assert any('"Orion" is on your watch list (+25)' in t for t in texts)
    assert any("you weight price change +20" in t for t in texts)

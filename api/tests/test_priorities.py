# written by: Derek Oum, Sokhom Sidhisakdeh Chhin
# tested by: Kim Seng Srun
# debugged by: Paulen Chhun
"""Personal priorities through the Web API (UC-23, Equation 6.4). UT-42, added in Report 3."""
from datetime import datetime, timezone
from decimal import Decimal

from app.db import SessionLocal
from app.models import ImportanceLevel, NewsItem
from classifier import seed_rules
from models import RuleMatch, ScoringRule


def _story(title, score, level, rule_code=None):
    with SessionLocal() as db:
        item = NewsItem(source_id=1, title=title, url=f"https://a.example/{title}", canonical_url=f"https://a.example/{title}",
                        importance_score=Decimal(score), importance_level=level, classified_at=datetime.now(timezone.utc))
        db.add(item)
        db.flush()
        if rule_code:
            rule = db.query(ScoringRule).filter_by(code=rule_code).one()
            db.add(RuleMatch(item_id=item.item_id, rule_id=rule.rule_id, field="title", contribution=Decimal(rule.weight)))
        db.commit()


def test_ut42_save_priorities_and_preview_and_see_personal_levels(signed_in):
    seed_rules(SessionLocal)
    _story("Orion API adds batch pricing", 50, ImportanceLevel.medium, "K3")
    _story("Join us for a meetup", 10, ImportanceLevel.low, "K6")

    view = signed_in.get("/priorities").json()
    assert [t["code"] for t in view["topics"]] == ["K1", "K2", "K3", "K4", "K5", "K6"]
    assert all(t["adjustment"] == 0 for t in view["topics"]) and view["watchWords"] == []
    pricing = next(t["ruleId"] for t in view["topics"] if t["code"] == "K3")

    # Before: the Medium story does not reach the default level (High).
    news = {n["title"]: n for n in signed_in.get("/news").json()}
    assert news["Orion API adds batch pricing"]["personalLevel"] == "medium"
    assert not news["Orion API adds batch pricing"]["notifies"]

    wanted = {"topics": [{"ruleId": pricing, "adjustment": 20}],
              "watchWords": [{"word": " Orion ", "points": 25}, {"word": "orion", "points": 10}]}
    preview = {n["title"]: n for n in signed_in.post("/priorities/preview", json=wanted).json()}
    pricing_story = preview["Orion API adds batch pricing"]
    assert pricing_story["personalScore"] == 95 and pricing_story["personalLevel"] == "high" and pricing_story["notifies"]
    assert {r["label"] for r in pricing_story["reasons"]} == {"Price change", "Orion"}
    assert signed_in.get("/priorities").json()["watchWords"] == []  # a preview saves nothing

    saved = signed_in.put("/priorities", json=wanted).json()
    assert saved["watchWords"] == [{"word": "Orion", "points": 25}]  # cleaned; the repeat dropped
    assert next(t for t in saved["topics"] if t["code"] == "K3")["adjustment"] == 20
    news = {n["title"]: n for n in signed_in.get("/news").json()}
    assert news["Orion API adds batch pricing"]["personalLevel"] == "high"
    assert news["Join us for a meetup"]["personalScore"] == 10 and news["Join us for a meetup"]["reasons"] == []

    # Clearing them goes back to the story's own score.
    signed_in.put("/priorities", json={"topics": [], "watchWords": []})
    assert {n["title"]: n for n in signed_in.get("/news").json()}["Orion API adds batch pricing"]["personalScore"] == 50


def test_bad_priorities_are_refused(signed_in):
    seed_rules(SessionLocal)
    assert signed_in.put("/priorities", json={"topics": [{"ruleId": 999, "adjustment": 20}]}).status_code == 422
    assert signed_in.put("/priorities", json={"topics": [{"ruleId": 1, "adjustment": 90}]}).status_code == 422
    assert signed_in.put("/priorities", json={"watchWords": [{"word": "<script>", "points": 25}]}).status_code == 422
    assert signed_in.put("/priorities", json={"watchWords": [{"word": "Orion", "points": 0}]}).status_code == 422
    too_many = [{"word": f"word{i}", "points": 10} for i in range(21)]
    assert signed_in.put("/priorities", json={"watchWords": too_many}).status_code == 422
    assert signed_in.get("/priorities").status_code == 200

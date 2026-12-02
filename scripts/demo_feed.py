# written by: Derek Oum, Likheng Yeo
# tested by: Sokhom Sidhisakdeh Chhin
# debugged by: Paulen Chhun
"""Demo Newsroom: a small RSS feed we control, to show the pipeline working by itself
(Demo 2, part g) and to run system test ST-04 (REQ-15, delivery within 30 minutes) live.

    python scripts/demo_feed.py serve                # newsroom page and feed at http://127.0.0.1:8765
    python scripts/demo_feed.py add-source           # register the feed as a source (or use Admin -> Sources)
    python scripts/demo_feed.py publish pricing      # publish a preset story, then follow it through the pipeline
    python scripts/demo_feed.py publish "Title" --summary "One line"
    python scripts/demo_feed.py presets              # list the preset stories and the score each should get
    python scripts/demo_feed.py reset                # remove earlier newsroom stories so the presets work again

A preset can be published once per reset: the collector skips an exact repost (same headline
and summary) of a story it already has (UC-11), so the newsroom refuses one and says why.

The worker collects this feed like any other source: the terms review and robots.txt
are checked, and stories published since the last check are stored, scored and sent.
Nothing is triggered by hand; the newsroom page (or `publish`) shows each stage as the
worker reaches it. Run the worker at demo pace so a story is picked up within a minute:

    python -m scheduler --scrape-interval 60 --classify-interval 15 --dispatch-interval 15
"""
import argparse
import json
import os
import sys
import threading
import time
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from email.utils import format_datetime
from html import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from xml.sax.saxutils import escape as xml_escape

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
DATA = ROOT / ".demo" / "feed.json"
PORT = int(os.environ.get("DEMO_FEED_PORT", "8765"))
BASE = f"http://127.0.0.1:{PORT}"
SOURCE_NAME = "Demo Newsroom"
REQ15_LIMIT = 30 * 60  # seconds

# Fictional companies and products, so no demo story can be mistaken for real news.
# Scores assume an official source (30 points) and the default rules (Table 6-6b).
PRESETS = {
    "release": ("Lumen Labs releases Orion 2, with lower API pricing",
                "Orion 2 is faster on long documents and costs less per token than Orion 1.",
                "90 High: K1 release +40, K3 pricing +20"),
    "ga": ("Orion 2 Vision is now generally available",
           "The image model leaves preview and is ready for production use.",
           "70 High: K1 release (general availability) +40"),
    "pricing": ("Orion API adds batch pricing for long documents",
                "Batch requests are billed at half the normal rate and finish within a day.",
                "50 Medium; High for a subscriber who watches \"Orion\" or weights pricing up"),
    "regulation": ("New AI regulation for general-purpose models published in draft",
                   "The draft asks model providers to publish training summaries and safety tests.",
                   "50 Medium; High for a subscriber who weights law and regulation up"),
    "retire": ("Lumen Labs will retire the Orion 1 API in March",
               "Applications still calling Orion 1 must move to Orion 2 before the cutoff.",
               "70 High: K2 shutdown +40"),
    "funding": ("Quill, a vector database startup, raises $40M in new funding",
                "The round will pay for a hosted version of its open-source database.",
                "50 Medium: K4 funding +20"),
    "meetup": ("Join us at the Lumen Labs developer meetup",
               "Talks, demos and pizza. Seats are limited.",
               "10 Low: K6 event -20"),
}


@dataclass
class Story:
    id: str
    title: str
    summary: str
    published: str  # ISO 8601, UTC

    @property
    def link(self):
        return f"{BASE}/story/{self.id}"

    @property
    def when(self):
        return datetime.fromisoformat(self.published)


_lock = threading.Lock()


def load():
    if not DATA.exists():
        return []
    return [Story(**s) for s in json.loads(DATA.read_text(encoding="utf-8"))]


def publish(title, summary=""):
    """Add a story to the feed, dated now. The id keeps links unique across demo runs."""
    with _lock:
        stories = load()
        now = datetime.now(timezone.utc).replace(microsecond=0)
        story = Story(f"{now:%Y%m%d-%H%M%S}-{len(stories) + 1}", " ".join(title.split()), " ".join(summary.split()),
                      now.isoformat())
        DATA.parent.mkdir(exist_ok=True)
        DATA.write_text(json.dumps([asdict(s) for s in [*stories, story]], indent=2), encoding="utf-8")
        return story


def rss(stories):
    items = "".join(
        f"<item><title>{xml_escape(s.title)}</title><link>{xml_escape(s.link)}</link>"
        f"<guid isPermaLink=\"true\">{xml_escape(s.link)}</guid>"
        f"<pubDate>{format_datetime(s.when, usegmt=True)}</pubDate>"
        f"<description>{xml_escape(s.summary)}</description></item>"
        for s in sorted(stories, key=lambda s: s.published, reverse=True))
    return ("<?xml version=\"1.0\" encoding=\"UTF-8\"?><rss version=\"2.0\"><channel>"
            f"<title>{SOURCE_NAME}</title><link>{BASE}/</link>"
            f"<description>Stories published live during the AI Newsletter demo</description>{items}</channel></rss>")


# ---------- following a story through the pipeline (needs DATABASE_URL) ----------

_factory = None


def factory():
    """A small session factory on the project database, or None when it is not configured."""
    global _factory
    if _factory is None:
        from collector.config import load_settings
        load_settings()
        if not os.environ.get("DATABASE_URL"):
            from dotenv import load_dotenv
            load_dotenv(ROOT / "api" / ".env", override=False)
        if not os.environ.get("DATABASE_URL"):
            return None
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
        from models import normalize_database_url
        engine = create_engine(normalize_database_url(os.environ["DATABASE_URL"]), pool_size=2, max_overflow=1,
                               pool_pre_ping=True, pool_recycle=300)
        _factory = sessionmaker(engine, expire_on_commit=False)
    return _factory


def next_scrape(db):
    """Seconds until the next scrape, judged from the gap between the last two (None if unknown)."""
    from sqlalchemy import select
    from models import CycleRun, CycleType
    starts = db.scalars(select(CycleRun.started_at).where(CycleRun.cycle_type == CycleType.scrape)
                        .order_by(CycleRun.started_at.desc()).limit(2)).all()
    if len(starts) < 2:
        return None
    gap = (starts[0] - starts[1]).total_seconds()
    return max(0, round(gap - (datetime.now(timezone.utc) - starts[0]).total_seconds()))


def earlier_copy(db, title, summary, before=None):
    """An item already stored with this exact headline and summary, or None.

    The collector skips such a story as a repost (UC-11), so publishing a preset a second
    time would never get past "Collected". Returns (item_id, collected_at)."""
    from sqlalchemy import or_, select
    from models import NewsItem
    if not summary:
        return None
    query = select(NewsItem.item_id, NewsItem.collected_at).where(
        NewsItem.title == title, or_(NewsItem.summary == summary, NewsItem.body == summary))
    if before is not None:
        query = query.where(NewsItem.collected_at < before)
    return db.execute(query.order_by(NewsItem.item_id).limit(1)).first()


def status(db, story):
    """Where one story is in the pipeline: collected, scored, queued, delivered."""
    from sqlalchemy import select
    from collector.content import canonicalize
    from models import ChannelConnection, Delivery, NewsItem, RuleMatch, ScoringRule, User
    item = db.scalar(select(NewsItem).where(NewsItem.canonical_url == canonicalize(story.link)))
    out = {"id": story.id, "title": story.title, "published": story.published, "stage": "published"}
    if item is None:
        copy = earlier_copy(db, story.title, story.summary, before=story.when)
        if copy is not None:
            out.update(stage="repost", repost_of=copy.item_id)
        return out

    def after(when):
        return None if when is None else round((when - story.when).total_seconds())

    out.update(stage="collected", item_id=item.item_id, collected=after(item.collected_at),
               repeat_of=item.duplicate_of)
    if item.classified_at:
        rules = db.execute(select(ScoringRule.name, RuleMatch.contribution).join(RuleMatch)
                           .where(RuleMatch.item_id == item.item_id)).all()
        seen, parts = set(), [{"label": f"{item.source.name} (source)", "points": item.source.base_weight}]
        for name, points in rules:
            if name not in seen:
                seen.add(name)
                parts.append({"label": name, "points": int(points)})
        out.update(stage="scored", scored=after(item.classified_at), score=int(item.importance_score),
                   level=item.importance_level.value, parts=parts)
    if item.dispatched_at:
        rows = db.execute(
            select(Delivery, ChannelConnection.channel_type, User.email)
            .join(ChannelConnection, ChannelConnection.channel_id == Delivery.channel_id)
            .join(User, User.user_id == ChannelConnection.user_id)
            .where(Delivery.item_id == item.item_id).order_by(Delivery.delivery_id)).all()
        out.update(stage="dispatched", dispatched=after(item.dispatched_at), deliveries=[
            {"to": email, "channel": channel.value, "status": d.status.value, "sent": after(d.sent_at),
             "personal_score": None if d.personal_score is None else int(d.personal_score),
             "why": d.personal_notes or []}
            for d, channel, email in rows])
        sent = [d["sent"] for d in out["deliveries"] if d["sent"] is not None]
        if sent and len(sent) == len(out["deliveries"]):
            out.update(stage="delivered", delivered=max(sent), req15=max(sent) <= REQ15_LIMIT)
    return out


def already_collected(title, summary):
    """Why this story cannot be published again, or None when it can."""
    f = factory()
    if f is None:
        return None
    try:
        with f() as db:
            copy = earlier_copy(db, " ".join(title.split()), " ".join(summary.split()))
    except Exception:  # database unreachable: publish anyway, the page will show what happens
        return None
    if copy is None:
        return None
    return (f"Already collected as news item #{copy.item_id} at {copy.collected_at:%H:%M} UTC. The collector skips an "
            f"exact repost (same headline and summary), so it would stop at Collected. Pick another story, edit the "
            f"text, or run: python scripts/demo_feed.py reset")


def reset(yes=False):
    """Remove earlier newsroom stories, from the feed and from the database, so the presets work again."""
    f = factory()
    if f is None:
        sys.exit("Set DATABASE_URL in .env first.")
    from sqlalchemy import delete, select
    from models import Delivery, NewsItem, Source
    with f.begin() as db:
        source_id = db.scalar(select(Source.source_id).where(Source.url == f"{BASE}/feed.xml"))
        items = [] if source_id is None else db.scalars(
            select(NewsItem.item_id).where(NewsItem.source_id == source_id)).all()
        deliveries = db.scalars(select(Delivery.delivery_id).where(Delivery.item_id.in_(items))).all() if items else []
        print(f"{len(load())} stories in the feed; {len(items)} news items from {SOURCE_NAME} "
              f"with {len(deliveries)} deliveries (their history entries) in the database.")
        if not yes and input("Delete them? [y/N] ").strip().lower() != "y":
            print("Nothing deleted.")
            return
        if items:
            db.execute(delete(Delivery).where(Delivery.item_id.in_(items)))
            db.execute(delete(NewsItem).where(NewsItem.item_id.in_(items)))  # rule matches cascade
    with _lock:
        if DATA.exists():
            DATA.write_text("[]", encoding="utf-8")
    print("Done. Every preset can be published again.")


def statuses():
    f = factory()
    stories = list(reversed(load()))[:12]
    if f is None:
        return {"database": False, "stories": [{"id": s.id, "title": s.title, "published": s.published,
                                                 "stage": "published"} for s in stories]}
    with f() as db:
        return {"database": True, "next_scrape": next_scrape(db), "stories": [status(db, s) for s in stories]}


def follow(story, timeout=REQ15_LIMIT):
    """Print each stage as the worker reaches it; the last line is the ST-04 verdict."""
    f = factory()
    if f is None:
        print("No DATABASE_URL: published, but cannot follow the story. Watch Admin -> Pipeline instead.")
        return
    print(f'Published  "{story.title}" at {story.when:%H:%M:%S} UTC')
    shown, started = set(), time.monotonic()
    while time.monotonic() - started < timeout:
        with f() as db:
            s = status(db, story)
            wait = next_scrape(db) if s["stage"] == "published" else None
        if s["stage"] == "repost":
            print(f"Skipped    an exact repost of news item #{s['repost_of']}: the collector does not store it again")
            return
        if s["stage"] == "published" and "wait" not in shown and wait is not None:
            print(f"           waiting for the worker's next scrape (about {wait} s)")
            shown.add("wait")
        if "collected" in s and "collected" not in shown:
            shown.add("collected")
            print(f"Collected  +{s['collected']:>4} s  stored as news item #{s['item_id']}")
            if s["repeat_of"]:
                print(f"           a repeat of item #{s['repeat_of']}: repeats are linked, not sent again")
                return
        if "score" in s and "scored" not in shown:
            shown.add("scored")
            why = ", ".join(f"{p['label']} {p['points']:+d}" for p in s["parts"])
            print(f"Scored     +{s['scored']:>4} s  {s['score']}/100, {s['level'].upper()}  ({why})")
        if "deliveries" in s and "dispatched" not in shown:
            shown.add("dispatched")
            print(f"Queued     +{s['dispatched']:>4} s  for {len(s['deliveries'])} channel(s) whose level it reaches")
            if not s["deliveries"]:
                print("           nobody's level was reached, so nothing is sent (as designed)")
                return
        for d in s.get("deliveries", []):
            key = ("sent", d["to"], d["channel"])
            if d["sent"] is not None and key not in shown:
                shown.add(key)
                mine = f"personal {d['personal_score']}" if d["why"] else "no personal changes"
                why = "; ".join(f"{w['label']} {w['points']:+d}" for w in d["why"])
                print(f"Delivered  +{d['sent']:>4} s  {d['channel']} -> {d['to']}  ({mine}{': ' + why if why else ''})")
        if s["stage"] == "delivered":
            verdict = "PASS" if s["req15"] else "FAIL"
            print(f"\nST-04 / REQ-15: delivered {s['delivered']} s after publishing (limit 30 min): {verdict}")
            return
        time.sleep(1)
    print("\nST-04 / REQ-15: not delivered within 30 minutes: FAIL")


# ---------- the newsroom web page ----------

PAGE = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Demo Newsroom</title>
<style>
:root{--ink:#16181d;--mute:#626875;--line:#e2dfd6;--paper:#f7f5ef;--card:#fff;--hi:#b42318;--md:#b54708;--lo:#475467;--ok:#067647;--accent:#1d3fd9}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.5 ui-sans-serif,system-ui,"Segoe UI",sans-serif}
main{max-width:980px;margin:0 auto;padding:36px 24px 80px}
.mast{display:flex;justify-content:space-between;align-items:end;border-bottom:2px solid var(--ink);padding-bottom:10px}
h1{font:700 34px/1 Georgia,"Times New Roman",serif;margin:0;letter-spacing:-.02em}.mast p{margin:0;color:var(--mute);font-size:13px;text-align:right}
h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:var(--mute);margin:28px 0 10px}
.presets{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:8px}
.presets button{text-align:left;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 12px;cursor:pointer;font:inherit;color:inherit}
.presets button:hover{border-color:var(--ink)}.presets b{display:block;font-size:14px}.presets span{color:var(--mute);font-size:12.5px}
form{display:flex;gap:8px;flex-wrap:wrap}input{flex:1;min-width:220px;padding:9px 11px;border:1px solid var(--line);border-radius:8px;font:inherit;background:#fff}
form button{background:var(--ink);color:#fff;border:0;border-radius:8px;padding:9px 16px;font:inherit;font-weight:600;cursor:pointer}
.story{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin-bottom:10px}
.story h3{margin:0 0 10px;font:600 17px/1.3 Georgia,serif}.steps{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.step{border-top:3px solid var(--line);padding-top:6px;font-size:12.5px;color:var(--mute)}.step b{display:block;color:var(--ink);font-size:13px}
.step.done{border-color:var(--ok)}.step.now{border-color:var(--accent);animation:pulse 1.2s infinite}
@keyframes pulse{50%{border-color:#c7d0f7}}.lvl{font-weight:700}.high{color:var(--hi)}.medium{color:var(--md)}.low{color:var(--lo)}
.who{margin-top:10px;font-size:12.5px;color:var(--mute)}.who div{padding:2px 0}.pass{display:inline-block;margin-top:8px;font-weight:700;color:var(--ok);font-size:13px}
.note{color:var(--mute);font-size:13px}code{font-size:12.5px}
</style>
<main>
<div class="mast"><h1>Demo Newsroom</h1><p>Feed <code>__BASE__/feed.xml</code><br><span id="next"></span></p></div>
<h2>Publish a story</h2>
<div class="presets" id="presets"></div>
<form id="custom" style="margin-top:10px"><input name="title" placeholder="Or write a headline" required maxlength="160"><input name="summary" placeholder="One-line summary (optional)" maxlength="300"><button>Publish</button></form>
<h2>Published stories, followed through the pipeline</h2><div id="stories"><p class="note">Nothing published yet.</p></div>
</main>
<script>
const presets = __PRESETS__;
const box = document.getElementById('presets');
for (const [key, [title, , expect]] of Object.entries(presets)) {
  const b = document.createElement('button');
  b.innerHTML = `<b></b><span></span>`; b.querySelector('b').textContent = title; b.querySelector('span').textContent = 'Expected: ' + expect;
  b.onclick = () => send({preset: key}); box.appendChild(b);
}
document.getElementById('custom').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target); send({title: f.get('title'), summary: f.get('summary')}); e.target.reset(); };
async function send(body) {
  const r = await fetch('/api/publish', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  if (!r.ok) alert((await r.json().catch(() => ({}))).error || 'Could not publish');
  refresh();
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
function step(label, done, now, text) { return `<div class="step ${done ? 'done' : now ? 'now' : ''}"><b>${label}</b>${text}</div>`; }
async function refresh() {
  const data = await (await fetch('/api/stories')).json();
  document.getElementById('next').textContent = !data.database ? 'No database configured: cannot follow stories' : data.next_scrape == null ? '' : `Next scrape in about ${data.next_scrape} s`;
  if (!data.stories.length) return;
  document.getElementById('stories').innerHTML = data.stories.map(s => {
    if (s.stage === 'repost') return `<div class="story"><h3>${esc(s.title)}</h3><div class="steps">
      ${step('Published', true, false, new Date(s.published).toLocaleTimeString())}
      ${step('Collected', false, false, `skipped: an exact repost of news item #${s.repost_of}`)}</div>
      <div class="who">The collector skips a story whose headline and summary it already has (UC-11). Publish a different story, or run <code>python scripts/demo_feed.py reset</code> to reuse the presets.</div></div>`;
    const order = ['published', 'collected', 'scored', 'dispatched', 'delivered'], at = order.indexOf(s.stage);
    const sent = (s.deliveries || []).filter(d => d.sent != null).length, total = (s.deliveries || []).length;
    const who = (s.deliveries || []).map(d => `<div>${d.status === 'sent' ? '✓' : '…'} ${esc(d.channel)} → ${esc(d.to)}${d.why.length ? ` · personal ${d.personal_score}: ${d.why.map(w => esc(w.label) + ' ' + (w.points > 0 ? '+' : '') + w.points).join(', ')}` : ''}</div>`).join('');
    return `<div class="story"><h3>${esc(s.title)}</h3><div class="steps">
      ${step('Published', true, false, new Date(s.published).toLocaleTimeString())}
      ${step('Collected', at >= 1, at === 0, at >= 1 ? `+${s.collected} s` : 'waiting for the scrape')}
      ${step('Scored', at >= 2, at === 1, at >= 2 ? `<span class="lvl ${s.level}">${s.score} ${s.level.toUpperCase()}</span> +${s.scored} s` : '')}
      ${step('Delivered', at >= 4, at === 2 || at === 3, at >= 3 ? (total ? `${sent} of ${total} sent` : 'below everyone\\'s level') + (at >= 4 ? ` +${s.delivered} s` : '') : '')}
    </div>${s.repeat_of ? `<div class="who">Linked as a repeat of item #${s.repeat_of}; repeats are not sent again.</div>` : ''}
    ${who ? `<div class="who">${who}</div>` : ''}${s.req15 ? `<span class="pass">ST-04 / REQ-15 passed: delivered ${s.delivered} s after publishing (limit 30 min)</span>` : ''}</div>`;
  }).join('');
}
refresh(); setInterval(refresh, 2000);
</script></html>"""


class Newsroom(BaseHTTPRequestHandler):
    server_version = "DemoNewsroom/1.0"

    def _send(self, code, body, kind="text/html; charset=utf-8"):
        data = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            pass  # the browser closed the tab or reloaded mid-reply; nothing to show in the demo window

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/":
            presets = json.dumps({k: list(v) for k, v in PRESETS.items()})
            self._send(200, PAGE.replace("__PRESETS__", presets).replace("__BASE__", BASE))
        elif path == "/robots.txt":
            self._send(200, "User-agent: *\nAllow: /\n", "text/plain; charset=utf-8")
        elif path == "/terms":
            self._send(200, "<h1>Demo Newsroom terms</h1><p>Collection is allowed for the AI Newsletter class demo.</p>")
        elif path == "/feed.xml":
            self._send(200, rss(load()), "application/rss+xml; charset=utf-8")
        elif path.startswith("/story/"):
            story = next((s for s in load() if s.id == path.rsplit("/", 1)[-1]), None)
            if story is None:
                self._send(404, "<h1>No such story</h1>")
            else:
                self._send(200, f"<title>{escape(story.title)}</title><h1>{escape(story.title)}</h1>"
                                f"<p>{escape(story.summary)}</p><p><i>{SOURCE_NAME}, {story.when:%B %d, %Y %H:%M} UTC</i></p>")
        elif path == "/api/stories":
            try:
                body = statuses()
            except Exception as exc:  # the page keeps working if the database is unreachable
                body = {"database": False, "error": type(exc).__name__,
                        "stories": [{"id": s.id, "title": s.title, "published": s.published, "stage": "published"}
                                    for s in reversed(load())]}
            self._send(200, json.dumps(body), "application/json")
        else:
            self._send(404, "<h1>Not found</h1>")

    def do_POST(self):
        if urlsplit(self.path).path != "/api/publish":
            self._send(404, "{}", "application/json")
            return
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        except ValueError:
            self._send(400, '{"error": "not JSON"}', "application/json")
            return
        if body.get("preset") in PRESETS:
            title, summary, _ = PRESETS[body["preset"]]
        else:
            title, summary = str(body.get("title") or "")[:160], str(body.get("summary") or "")[:300]
        if len(title.strip()) < 3:
            self._send(400, '{"error": "a headline is needed"}', "application/json")
            return
        if problem := already_collected(title, summary):
            self._send(409, json.dumps({"error": problem}), "application/json")
            return
        story = publish(title, summary)
        print(f'[newsroom] published "{story.title}"', flush=True)
        self._send(200, json.dumps(asdict(story)), "application/json")

    def log_message(self, fmt, *args):
        # Show the worker's visits: that is the automation the demo is about.
        if self.path.startswith("/feed.xml") or self.path.startswith("/robots.txt"):
            agent = self.headers.get("User-Agent", "")
            who = "the worker's collector" if "AINewsCollector" in agent else agent or "someone"
            print(f"[newsroom] {datetime.now():%H:%M:%S}  {self.path} read by {who}", flush=True)


def add_source():
    """Register the feed as an official-weight RSS source whose terms were reviewed (REQ-20)."""
    f = factory()
    if f is None:
        sys.exit("Set DATABASE_URL in .env first.")
    from sqlalchemy import select
    from models import Source, SourceType
    url = f"{BASE}/feed.xml"
    with f.begin() as db:
        source = db.scalar(select(Source).where(Source.url == url))
        if source is None:
            db.add(Source(name=SOURCE_NAME, source_type=SourceType.rss, url=url, base_weight=30, is_active=True,
                          config={"terms_status": "allowed", "terms_url": f"{BASE}/terms", "min_interval_seconds": 1}))
            print(f"Added source {SOURCE_NAME!r} ({url}). The worker collects it on its next scrape.")
        else:
            source.is_active = True
            print(f"Source {source.name!r} is already there; made sure it is switched on.")


def main():
    parser = argparse.ArgumentParser(description="Demo Newsroom: an RSS feed we control, for the live demo.")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("serve", help="serve the newsroom page and the feed")
    sub.add_parser("add-source", help="register the feed as a source in the database")
    sub.add_parser("presets", help="list the preset stories")
    p = sub.add_parser("publish", help="publish a story, then follow it through the pipeline")
    p.add_argument("title", help="a preset name, or a headline")
    p.add_argument("--summary", default="")
    p.add_argument("--no-follow", action="store_true", help="publish and exit")
    r = sub.add_parser("reset", help="remove earlier newsroom stories (feed and database) so presets work again")
    r.add_argument("--yes", action="store_true", help="do not ask first")
    args = parser.parse_args()

    if args.command == "serve":
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Newsroom)
        print(f"Demo Newsroom at {BASE}/   feed: {BASE}/feed.xml   (Ctrl+C to stop)", flush=True)
        print("Not a source yet? Run: python scripts/demo_feed.py add-source  (or add it in Admin -> Sources:"
              f" RSS, {BASE}/feed.xml, weight 30, terms {BASE}/terms)", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            server.server_close()
    elif args.command == "add-source":
        add_source()
    elif args.command == "presets":
        for key, (title, _, expect) in PRESETS.items():
            print(f"{key:<11} {title}\n            expected: {expect}")
    elif args.command == "reset":
        reset(args.yes)
    else:
        title, summary = (PRESETS[args.title][:2] if args.title in PRESETS else (args.title, args.summary))
        if problem := already_collected(title, summary):
            sys.exit(problem)
        story = publish(title, summary)
        if args.no_follow:
            print(f'Published "{story.title}"')
        else:
            follow(story)


if __name__ == "__main__":
    main()

# written by: Derek Oum, Kim Seng Srun
# tested by: Sokhom Sidhisakdeh Chhin
# debugged by: Paulen Chhun
"""Run every automated test suite, measure coverage, and report the results against
the test designs (Report 2 and Report 3, Section 11).

    python run_tests.py              # all four suites with coverage; reports in reports/
    python run_tests.py --no-cov     # faster: no coverage
    python run_tests.py -k ut0       # only tests whose names match (pytest -k; Vitest -t)

The pipeline and Web API suites need PostgreSQL. If PGHOST/PGPORT/PGUSER (and PGPASSWORD)
do not reach a server, a throwaway one is started (the pgserver package) and removed after.
The web suite (Vitest) needs Node.js; it installs the web packages itself the first time.

Writes:
    reports/test-report.html     every test grouped by design ID, and coverage against the targets
    reports/coverage/index.html  line-by-line coverage
    reports/summary.md           the same summary in Markdown (also the GitHub Actions job summary)
    reports/<suite>.xml          JUnit XML for each suite
"""
#testing test
import argparse
import html
import json
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REPORTS = ROOT / "reports"
COVERAGE_FILE = REPORTS / ".coverage"

# idk adding sth

@dataclass
class Suite:
    key: str
    name: str
    cwd: Path
    args: list


SUITES = [
    Suite("pipeline", "Pipeline (collector, classifier, notifier, scheduler)", ROOT, ["tests"]),
    Suite("api", "Web API", ROOT / "api", []),
    Suite("discord", "Discord prototype", ROOT / "NewsDistribution", ["tests"]),
    Suite("web", "Web client (Vitest)", ROOT / "web", []),
]

# What each design ID tests (Report 2, Section 11; Report 3, Tables 37, 39 and 40).
DESIGNS = {
    "UT-01": "Score: official release with pricing, seen by 3 sources = 100, High",
    "UT-02": "Score: official shutdown notice = 70, the lowest High",
    "UT-03": "Score: price cut on a news site = 40, the lowest Medium",
    "UT-04": "Score: meetup post = 10, Low",
    "UT-05": "Level boundaries at 0, 39, 40, 69, 70, 100",
    "UT-06": "Score kept between 0 and 100",
    "UT-07": "A rule counts once; whole words only",
    "UT-08": "Classify cycle scores every item; an inactive rule is unused",
    "UT-09": "Same story: one announcement worded two ways",
    "UT-10": "Same story: two different stories stay apart",
    "UT-11": "Same story: 3 days apart is the same, 4 days is not",
    "UT-12": "find_original picks the closest earlier story",
    "UT-15": "Retry waits 1, 2, 4, 8 minutes; a longer wait asked by the channel wins",
    "UT-16": "Fifth failed try and a permanent error both give up",
    "UT-17": "Dispatch queues one delivery per matching channel, once",
    "UT-18": "Send: success is marked sent, an error goes to the retry handler",
    "UT-19": "Verification code expires after 10 minutes",
    "UT-20": "Three wrong codes, then a new code is needed",
    "UT-21": "Channel verification by code; only the code's hash is stored",
    "UT-22": "Importance threshold and followed sources",
    "UT-23": "Passwords hashed; duplicate or short passwords refused",
    "UT-24": "Sessions: log in, use, log out",
    "UT-25": "Admin pages refuse a subscriber",
    "UT-26": "Each adapter accepts only its own contact format",
    "UT-27": "Message has source, headline, level, summary and link",
    "UT-28": "Discord 200/429/404 and Telegram 200/429/403 are read correctly",
    "UT-33": "Contacts encrypted and unique per account",
    "UT-34": "Telegram start token: fresh, tampered, expired",
    "UT-38": "Personal score: topic preferences move a story up or down for one subscriber",
    "UT-39": "Personal score: watch-list words, matched as whole words, counted once",
    "UT-40": "Personal score kept between 0 and 100, with the reasons listed",
    "UT-41": "Dispatch uses each subscriber's personal level, and records it",
    "UT-42": "Priorities API: save topics and watch words, preview personal levels",
    "IT-02": "Recipient choice with prepared profiles and channels",
    "IT-03": "Collect, classify, dispatch and deliver through the database (IT-03 to IT-05)",
    "IT-06": "Failing channel (429, 500, then 404): waits follow the table, nothing sent twice",
    "IT-07": "Web API and database over HTTP",
    "IT-08": "Telegram start link, then a /start update",
    "ST-11": "Two dispatchers at once send every delivery exactly once",
    "BUILD": "Added while building (beyond the designed tests)",
}

# Tests whose names do not start with their design ID (Report 3, Tables 37 and 39).
NAMED = {
    "test_collected_stories_are_linked_scored_and_delivered_once": ["IT-03"],
    "test_expired_code_rejected": ["UT-19"],
    "test_wrong_codes_three_tries_then_new_code_needed": ["UT-20"],
    "test_email_channel_verify_happy_path": ["UT-21"],
    "test_profile_threshold_and_sources": ["UT-22"],
    "test_register_rejects_duplicate_and_short_password": ["UT-23"],
    "test_register_login_logout": ["UT-23", "UT-24"],
    "test_contact_is_encrypted_and_unique_per_account": ["UT-33"],
    "test_telegram_token_roundtrip_and_tamper": ["UT-34"],
    "test_telegram_start_links_verified_channel": ["IT-08"],
    "test_validate_contact": ["UT-26"],
    "test_format_has_five_elements": ["UT-27"],
    "test_format_truncates_long_summary": ["UT-27"],
    "test_send_ok_and_blocks_mentions": ["UT-28"],
    "test_rate_limit_returns_retry_after": ["UT-28"],
    "test_deleted_webhook_is_permanent": ["UT-28"],
    "test_server_error_is_retryable": ["UT-28"],
    "test_network_error_is_retryable": ["UT-28"],
    "test_bad_priorities_are_refused": ["UT-42"],
}

# Statement-coverage targets (Report 2, Section 11.2; Report 3, Table 38).
TARGETS = [
    ("classifier/service.py", 90), ("classifier/rules.py", 90), ("classifier/personal.py", 90),
    ("collector/dedup.py", 90), ("notifier/dispatcher.py", 90), ("notifier/retry.py", 90),
    ("scheduler/job_runner.py", 80), ("models.py", 80), ("api/app (all files)", 80),
    ("api/app/adapters.py", 80), ("api/app/telegram_bot.py", 80),
    ("collector/content.py", 90), ("collector/service.py", 80), ("collector/http.py", 90),
]


@dataclass
class Result:
    suite: str
    name: str
    status: str  # passed, failed, skipped
    seconds: float
    designs: list = field(default_factory=list)
    message: str = ""


def design_ids(suite, name):
    base = name.split("[")[0]
    found = re.match(r"test_(ut|it|st)(\d{2})", base)
    if found:
        return [f"{found.group(1).upper()}-{found.group(2)}"]
    if base in NAMED:
        return NAMED[base]
    if suite == "web":  # Vitest names carry the ID in the title, e.g. "UT-20: three wrong codes..."
        return [f"{a}-{n}" for a, n in re.findall(r"\b(UT|IT|ST)-(\d{2})\b", name)] or ["BUILD"]
    if suite == "api":
        return ["IT-07"]  # every API test runs the Web API and database together over HTTP
    return ["BUILD"]


def postgres_reachable():
    """True when the libpq settings (PGHOST, PGPORT, PGUSER, PGPASSWORD) reach a server."""
    import psycopg
    try:
        psycopg.connect("dbname=postgres", connect_timeout=3).close()
        return True
    except psycopg.OperationalError:
        return False


def start_embedded_postgres():
    """Start a throwaway PostgreSQL server (the pgserver package ships its own binaries) and
    point the libpq settings at it, so the suites run on a machine with no PostgreSQL installed.
    Returns the server handle; it stops and deletes its data when the handle is cleaned up."""
    import tempfile
    from urllib.parse import parse_qs, urlsplit
    try:
        import pgserver
    except ImportError:
        sys.exit("No PostgreSQL server found and pgserver is not installed. Run:\n"
                 "    pip install -r requirements.txt\n"
                 "or point PGHOST/PGPORT/PGUSER/PGPASSWORD at a server you have.")
    print("No PostgreSQL server found: starting a throwaway one for the tests...", flush=True)
    server = pgserver.get_server(tempfile.mkdtemp(prefix="ainews-test-pg-"), cleanup_mode="delete")
    uri = urlsplit(server.get_uri())
    host = parse_qs(uri.query).get("host", [uri.hostname or ""])[0]  # a socket folder on Linux/macOS
    os.environ.update(PGHOST=host, PGUSER=uri.username or "postgres", PGPASSWORD=uri.password or "")
    if uri.port:
        os.environ["PGPORT"] = str(uri.port)
    return server


def run_web_suite(suite, name_filter):
    """The web client's Vitest tests. Installs the web packages first if they are missing."""
    import shutil
    xml = REPORTS / f"{suite.key}.xml"
    print(f"\n=== {suite.name} ===", flush=True)
    npm = shutil.which("npm")
    if not npm:
        print("Skipped: Node.js (npm) is not installed. Get it from https://nodejs.org", flush=True)
        return 0, xml
    started = time.monotonic()
    if not (suite.cwd / "node_modules" / ".bin").exists():
        print("Installing the web packages (npm ci), once...", flush=True)
        if subprocess.call([npm, "ci", "--no-audit", "--no-fund"], cwd=suite.cwd):
            return 1, xml
    command = [npm, "exec", "--", "vitest", "run", "--passWithNoTests", "--reporter=dot",
               "--reporter=junit", f"--outputFile.junit={xml}"]
    if name_filter:
        command += ["-t", name_filter]
    code = subprocess.call(command, cwd=suite.cwd)
    print(f"({time.monotonic() - started:.1f} s)", flush=True)
    return code, xml


def run_suite(suite, coverage, extra):
    if suite.key == "web":
        return run_web_suite(suite, extra[1] if extra else None)
    xml = REPORTS / f"{suite.key}.xml"
    command = [sys.executable, "-m", "pytest", *suite.args, "-q", "-p", "no:cacheprovider",
               f"--junitxml={xml}", *extra]
    env = dict(os.environ)
    if coverage:
        env["COVERAGE_FILE"] = str(COVERAGE_FILE)
        command += [f"--cov={ROOT}", f"--cov-config={ROOT / '.coveragerc'}", "--cov-append", "--cov-report="]
    print(f"\n=== {suite.name} ===", flush=True)
    started = time.monotonic()
    code = subprocess.call(command, cwd=suite.cwd, env=env)
    print(f"({time.monotonic() - started:.1f} s)", flush=True)
    return code, xml


def read_junit(suite, xml):
    if not xml.exists():
        return []
    results = []
    for case in ET.parse(xml).getroot().iter("testcase"):
        name = case.get("name")
        status, message = "passed", ""
        for tag in ("failure", "error"):
            node = case.find(tag)
            if node is not None:
                status, message = "failed", (node.get("message") or "")[:300]
        if case.find("skipped") is not None:
            status, message = "skipped", (case.find("skipped").get("message") or "")[:300]
        results.append(Result(suite.key, name, status, float(case.get("time") or 0), design_ids(suite.key, name), message))
    return results


def measure_coverage():
    """Per-file statement coverage, keyed by path relative to the repository root."""
    import coverage
    cov = coverage.Coverage(data_file=str(COVERAGE_FILE), config_file=str(ROOT / ".coveragerc"))
    cov.load()
    cov.html_report(directory=str(REPORTS / "coverage"), title="AI Newsletter coverage")
    out = REPORTS / "coverage.json"
    cov.json_report(outfile=str(out))
    files = {}
    for path, data in json.loads(out.read_text(encoding="utf-8"))["files"].items():
        rel = Path(path).resolve().relative_to(ROOT).as_posix() if Path(path).is_absolute() else Path(path).as_posix()
        files[rel] = (data["summary"]["covered_lines"], data["summary"]["num_statements"])
    return files


def percent(files, target):
    if target.endswith("(all files)"):
        prefix = target.split(" ")[0] + "/"
        rows = [v for k, v in files.items() if k.startswith(prefix)]
    else:
        rows = [files[target]] if target in files else []
    covered, total = sum(r[0] for r in rows), sum(r[1] for r in rows)
    return None if not total else round(100 * covered / total)


def grouped(results):
    groups = {}
    for r in results:
        for d in r.designs:
            groups.setdefault(d, []).append(r)
    order = lambda d: ("Z" if d == "BUILD" else {"UT": "A", "IT": "B", "ST": "C"}[d[:2]], d)  # noqa: E731
    return sorted(groups.items(), key=lambda kv: order(kv[0]))


def summary_markdown(results, coverage_rows, elapsed):
    passed = sum(r.status == "passed" for r in results)
    failed = sum(r.status == "failed" for r in results)
    lines = [f"## AI Newsletter tests: {passed} passed, {failed} failed ({elapsed:.0f} s)", "",
             "| Suite | Tests | Passed | Failed |", "|---|---:|---:|---:|"]
    for suite in SUITES:
        rows = [r for r in results if r.suite == suite.key]
        lines.append(f"| {suite.name} | {len(rows)} | {sum(r.status == 'passed' for r in rows)} | "
                     f"{sum(r.status == 'failed' for r in rows)} |")
    lines += ["", "### By test design", "", "| ID | What it checks | Tests | Result |", "|---|---|---:|---|"]
    for design, rows in grouped(results):
        ok = all(r.status == "passed" for r in rows)
        lines.append(f"| {design if design != 'BUILD' else '—'} | {DESIGNS.get(design, '')} | {len(rows)} | "
                     f"{'Passed' if ok else 'FAILED'} |")
    if coverage_rows:
        lines += ["", "### Coverage against the targets", "", "| Code | Coverage | Target | |", "|---|---:|---:|---|"]
        for name, value, target in coverage_rows:
            shown = "—" if value is None else f"{value}%"
            verdict = "" if value is None else ("Met" if value >= target else "Below")
            lines.append(f"| {name} | {shown} | {target}% | {verdict} |")
    failures = [r for r in results if r.status == "failed"]
    if failures:
        lines += ["", "### Failures", ""] + [f"- `{r.name}` ({r.suite}): {r.message}" for r in failures]
    return "\n".join(lines) + "\n"


def summary_html(results, coverage_rows, elapsed):
    passed = sum(r.status == "passed" for r in results)
    failed = sum(r.status == "failed" for r in results)
    esc = html.escape
    cards = []
    for design, rows in grouped(results):
        ok = all(r.status == "passed" for r in rows)
        items = "".join(
            f'<li class="{r.status}"><span class="dot"></span><code>{esc(r.name)}</code>'
            f'<span class="t">{r.seconds * 1000:.0f} ms</span>'
            + (f'<div class="msg">{esc(r.message)}</div>' if r.message and r.status == "failed" else "") + "</li>"
            for r in rows)
        label = "Added while building" if design == "BUILD" else design
        cards.append(f'<section class="card {"ok" if ok else "bad"}"><header><b>{esc(label)}</b>'
                     f'<span>{esc(DESIGNS.get(design, "") if design != "BUILD" else "")}</span>'
                     f'<em>{"Passed" if ok else "Failed"}</em></header><ul>{items}</ul></section>')
    cov = ""
    if coverage_rows:
        trs = "".join(
            f'<tr><td><code>{esc(n)}</code></td><td class="bar"><i style="width:{v or 0}%"></i>'
            f'<s style="left:{t}%"></s></td><td>{"—" if v is None else f"{v}%"}</td><td>{t}%</td>'
            f'<td class="{"met" if v is not None and v >= t else "below"}">'
            f'{"" if v is None else ("Met" if v >= t else "Below")}</td></tr>'
            for n, v, t in coverage_rows)
        cov = (f'<h2>Coverage against the Report 2 targets</h2><p class="note">Statement coverage. '
               f'The mark on each bar is the target. <a href="coverage/index.html">Line-by-line report</a></p>'
               f'<table><tr><th>Code</th><th></th><th>Covered</th><th>Target</th><th></th></tr>{trs}</table>')
    suites = "".join(
        f'<div><b>{sum(r.suite == s.key for r in results)}</b><span>{esc(s.name)}</span></div>' for s in SUITES)
    return f"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AI Newsletter test report</title>
<style>
:root{{--ink:#14171f;--mute:#5d6472;--line:#e3e1da;--paper:#faf9f6;--ok:#17804a;--bad:#c2341d;--accent:#2f4bd8}}
*{{box-sizing:border-box}}body{{margin:0;font:15px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--paper)}}
main{{max-width:1100px;margin:0 auto;padding:40px 28px 80px}}h1{{font-size:30px;margin:0 0 4px;letter-spacing:-.01em}}
h2{{font-size:19px;margin:44px 0 6px}}.sub,.note{{color:var(--mute);margin:0}}
.totals{{display:flex;gap:14px;flex-wrap:wrap;margin:26px 0 8px}}.totals div{{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 16px;min-width:150px}}
.totals b{{display:block;font-size:26px}}.totals span{{color:var(--mute);font-size:13px}}
.totals .pass b{{color:var(--ok)}}.totals .fail b{{color:var(--bad)}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:12px;margin-top:14px}}
.card{{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 14px;border-top:3px solid var(--ok)}}
.card.bad{{border-top-color:var(--bad)}}.card header{{display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:baseline}}
.card header span{{color:var(--mute);font-size:13px}}.card em{{font-style:normal;font-size:12px;font-weight:600;color:var(--ok)}}
.card.bad em{{color:var(--bad)}}ul{{list-style:none;margin:8px 0 0;padding:0}}li{{display:flex;gap:8px;align-items:center;font-size:12.5px;padding:2px 0;flex-wrap:wrap}}
li code{{flex:1;overflow-wrap:anywhere}}.dot{{width:7px;height:7px;border-radius:50%;background:var(--ok);flex:none}}
li.failed .dot{{background:var(--bad)}}li.skipped .dot{{background:#aaa}}.t{{color:var(--mute);font-variant-numeric:tabular-nums}}
.msg{{flex-basis:100%;color:var(--bad);font-family:ui-monospace,monospace;font-size:12px}}
table{{width:100%;border-collapse:collapse;margin-top:12px;background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden}}
th,td{{text-align:left;padding:8px 12px;border-bottom:1px solid var(--line);font-size:13.5px}}th{{color:var(--mute);font-weight:600}}
.bar{{width:38%;position:relative}}.bar i{{display:block;height:8px;border-radius:4px;background:var(--accent)}}
.bar s{{position:absolute;top:6px;width:2px;height:16px;background:var(--ink)}}.met{{color:var(--ok);font-weight:600}}.below{{color:var(--bad);font-weight:600}}
a{{color:var(--accent)}}
</style>
<main>
<h1>AI Newsletter: automated test report</h1>
<p class="sub">Run {datetime.now():%B %d, %Y at %H:%M} in {elapsed:.0f} seconds. Each card is one test design from Report 2 or Report 3, Section 11, with the tests that carry it out.</p>
<div class="totals"><div class="pass"><b>{passed}</b><span>passed</span></div><div class="fail"><b>{failed}</b><span>failed</span></div>{suites}</div>
<h2>Tests by design ID</h2><div class="grid">{''.join(cards)}</div>
{cov}
</main></html>"""


def main():
    parser = argparse.ArgumentParser(description="Run every test suite and report against the test designs.")
    parser.add_argument("--no-cov", action="store_true", help="skip coverage (faster)")
    parser.add_argument("-k", help="only run tests whose names match this pytest expression")
    args = parser.parse_args()

    REPORTS.mkdir(exist_ok=True)
    for old in [COVERAGE_FILE, *REPORTS.glob("*.xml")]:
        old.unlink(missing_ok=True)
    extra = ["-k", args.k] if args.k else []
    started = time.monotonic()
    server = None if postgres_reachable() else start_embedded_postgres()
    codes, results = [], []
    try:
        for suite in SUITES:
            code, xml = run_suite(suite, not args.no_cov, extra)
            # 5 = nothing matched -k in this suite, which is fine when filtering.
            codes.append(0 if (code == 5 and args.k) else code)
            results += read_junit(suite, xml)
    finally:
        if server is not None:
            server.cleanup()
    elapsed = time.monotonic() - started

    coverage_rows = []
    if not args.no_cov and COVERAGE_FILE.exists():
        files = measure_coverage()
        coverage_rows = [(name, percent(files, name), target) for name, target in TARGETS]

    markdown = summary_markdown(results, coverage_rows, elapsed)
    (REPORTS / "summary.md").write_text(markdown, encoding="utf-8")
    (REPORTS / "test-report.html").write_text(summary_html(results, coverage_rows, elapsed), encoding="utf-8")
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as out:
            out.write(markdown)

    print("\n" + markdown)
    print(f"Report: {REPORTS / 'test-report.html'}")
    sys.exit(max(codes) if any(codes) else 0)


if __name__ == "__main__":
    main()

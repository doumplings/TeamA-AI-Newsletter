# written by: Derek Oum, Paulen Chhun
# tested by: Kim Seng Srun
# debugged by: Likheng Yeo
"""Put the web app on Netlify, connected to the API running on this computer.

    python scripts/go_public.py                  # tunnel to the API on port 8000, build, deploy, stay open
    python scripts/go_public.py --api http://127.0.0.1:8001 --site my-site-name

Netlify serves the built web app. Every /api request is forwarded by Netlify to a
Cloudflare quick tunnel that reaches the API on this computer, so the browser sees one
site: the session cookie and log-in work as they do locally. Real data and logins work
only while this script (the tunnel), the API and the database are up; press Ctrl+C to
close the tunnel. A quick tunnel gets a new address each time, so each run redeploys.

Needs: cloudflared (CLOUDFLARED=path, on PATH, or in C:/Users/<you>/tools/cloudflared/),
and the Netlify CLI signed in once:  npx -y netlify-cli@latest login
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
DIST = WEB / "dist"
TUNNEL_URL = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")


def find_cloudflared(given):
    for candidate in (given, os.environ.get("CLOUDFLARED"), shutil.which("cloudflared"),
                      str(Path.home() / "tools" / "cloudflared" / "cloudflared.exe")):
        if candidate and Path(candidate).exists():
            return candidate
    sys.exit("cloudflared not found. Download it from https://github.com/cloudflare/cloudflared/releases "
             "and pass --cloudflared PATH (or set CLOUDFLARED).")


def open_tunnel(cloudflared, api):
    """Start a quick tunnel to the API and return (process, public address)."""
    process = subprocess.Popen([cloudflared, "tunnel", "--no-autoupdate", "--url", api],
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    found, lines = {}, []

    def read():
        for line in process.stdout:
            lines.append(line.rstrip())
            match = TUNNEL_URL.search(line)
            if match and "url" not in found:
                found["url"] = match.group(0)

    threading.Thread(target=read, daemon=True).start()
    deadline = time.monotonic() + 120  # the first run of a new cloudflared.exe can be slow (virus scan)
    while "url" not in found and time.monotonic() < deadline and process.poll() is None:
        time.sleep(0.3)
    if "url" not in found:
        process.kill()
        print("\n".join(lines[-15:]))
        sys.exit("The tunnel did not start (cloudflared's last lines are above). Try again in a minute.")
    return process, found["url"]


def wait_for(url, seconds=60):
    """The tunnel's address takes a few seconds to resolve; the API's /health says it is through."""
    ok = threading.Event()

    def poll():
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline and not ok.is_set():
            try:
                with urllib.request.urlopen(url + "/health", timeout=10) as response:
                    if response.status == 200:
                        ok.set()
            except OSError:
                time.sleep(2)

    # A DNS lookup can hang past urlopen's timeout on Windows, so the whole check has a hard limit.
    threading.Thread(target=poll, daemon=True).start()
    return ok.wait(seconds)


def run(command, cwd, env=None):
    print("  $ " + " ".join(command), flush=True)
    return subprocess.run(command, cwd=cwd, env=env, text=True, encoding="utf-8", errors="replace",
                          capture_output=True)


def main():
    parser = argparse.ArgumentParser(description="Deploy the web app to Netlify, connected to this computer's API.")
    parser.add_argument("--api", default="http://127.0.0.1:8000", help="the running API (default: port 8000)")
    parser.add_argument("--site", default=os.environ.get("NETLIFY_SITE", "ai-newsletter-teama"),
                        help="Netlify site name, created on the first run")
    parser.add_argument("--cloudflared", help="path to cloudflared.exe")
    parser.add_argument("--no-build", action="store_true", help="deploy the existing web/dist")
    parser.add_argument("--no-wait", action="store_true", help="deploy and exit (closes the tunnel)")
    args = parser.parse_args()
    npx = shutil.which("npx") or sys.exit("npx (Node.js) is needed.")

    print(f"1. Opening a tunnel to the API at {args.api} ...", flush=True)
    tunnel, address = open_tunnel(find_cloudflared(args.cloudflared), args.api)
    print(f"   {address}", flush=True)
    if not wait_for(address, seconds=30):
        # Some networks (campus DNS, for one) do not resolve trycloudflare.com names;
        # Netlify's servers do, so this is only a warning.
        print("   Could not reach the tunnel from this computer (often a local DNS block). "
              f"Deploying anyway; check {args.api}/health answers locally.", flush=True)

    try:
        if not args.no_build:
            print("2. Building the web app (live mode) ...", flush=True)
            built = run([npx, "vite", "build"], WEB, {**os.environ, "VITE_API_MODE": "live"})
            if built.returncode:
                print(built.stdout[-2000:], built.stderr[-2000:])
                sys.exit("The build failed.")
        # Netlify reads the first matching rule: /api goes to the tunnel, every other path to the app.
        (DIST / "_redirects").write_text(f"/api/*  {address}/:splat  200!\n/*  /index.html  200\n", encoding="utf-8")

        print(f"3. Deploying to Netlify site '{args.site}' ...", flush=True)
        base = [npx, "-y", "netlify-cli@latest", "deploy", "--prod", "--no-build", "--dir", str(DIST), "--json"]
        deployed = run(base + ["--site", args.site], WEB)
        if deployed.returncode and "not found" in (deployed.stdout + deployed.stderr).lower():
            print("   No site with that name yet; creating it.", flush=True)
            deployed = run(base + ["--site-name", args.site], WEB)
        if deployed.returncode:
            print(deployed.stdout[-3000:], deployed.stderr[-3000:])
            sys.exit("The deploy failed (see above). Signed in?  npx -y netlify-cli@latest login")
        url = re.search(r'"url"\s*:\s*"([^"]+)"', deployed.stdout)
        print(f"\nLive at {url.group(1) if url else '(see the Netlify dashboard)'}", flush=True)
        print(f"API through {address}", flush=True)

        if args.no_wait:
            return
        print("\nKeep this window open while you use the site. Ctrl+C closes the tunnel.", flush=True)
        while tunnel.poll() is None:
            time.sleep(1)
        print("The tunnel closed.")
    except KeyboardInterrupt:
        # Ctrl+C is the normal way to stop; the finally block closes the tunnel.
        print("\nClosing the tunnel; the site's data stops until the next run.", flush=True)
    finally:
        if tunnel.poll() is None:
            tunnel.terminate()


if __name__ == "__main__":
    main()

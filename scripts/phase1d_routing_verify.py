"""Phase 1D Prompt 2 routing validation script.

Default mode runs controlled local verification (no external network calls).
Pass --live with owner-approved RAKSHAPATH_OSRM_URL and RAKSHAPATH_OSRM_PROBE
to verify the real HTTPS OSRM endpoint without interception.
"""
import argparse
import functools
import http.server
import json
import math
import os
import secrets
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

PORT_API = 8125
PORT_UI = 5175


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def metres(lat1, lon1, lat2, lon2):
    dy = math.radians(lat1 - lat2)
    dx = math.radians(lon1 - lon2)
    factor = math.cos(math.radians(lat1)) * math.cos(math.radians(lat2))
    h = math.sin(dy / 2) ** 2 + factor * math.sin(dx / 2) ** 2
    return 12742000 * math.asin(math.sqrt(min(1, h)))


def api_call(path, method="GET", token=None, body=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(
        f"http://127.0.0.1:{PORT_API}{path}",
        data=json.dumps(body).encode("utf8") if body is not None else None,
        headers=headers,
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return resp.status, json.loads(resp.read().decode("utf8"))
    except urllib.error.HTTPError as exc:
        return exc.code, json.loads(exc.read().decode("utf8"))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="Verify owner-configured HTTPS OSRM endpoint without interception")
    args = parser.parse_args()

    if args.live:
        missing = [k for k in ("RAKSHAPATH_OSRM_URL", "RAKSHAPATH_OSRM_PROBE") if not os.getenv(k)]
        if missing:
            print(f"BLOCKED: Missing owner-approved configuration: {', '.join(missing)}")
            sys.exit(2)

    data_dir = tempfile.mkdtemp(prefix="rp_routing_")
    password = secrets.token_hex(20)
    env = {k: v for k, v in os.environ.items() if not k.startswith("RAKSHAPATH_")}
    env.update(
        PYTHONPATH="backend",
        RAKSHAPATH_ENV="staging",
        RAKSHAPATH_DATA_DIR=data_dir,
        RAKSHAPATH_JWT_SECRET=secrets.token_hex(40),
        RAKSHAPATH_CORS_ORIGINS=f"http://127.0.0.1:{PORT_UI}",
        RAKSHAPATH_TEST_FIXTURES="synthetic",
        RAKSHAPATH_FIXTURE_PASSWORD=password,
    )
    if args.live:
        for k in ("RAKSHAPATH_OSRM_URL", "RAKSHAPATH_OSRM_PROBE", "RAKSHAPATH_OSRM_BEARER"):
            if os.getenv(k):
                env[k] = os.environ[k]

    subprocess.run([sys.executable, "-m", "raksh_path.staging_fixtures", "refresh"], env=env, check=True)
    server = http.server.ThreadingHTTPServer(
        ("127.0.0.1", PORT_UI),
        functools.partial(QuietHandler, directory="frontend/dist"),
    )
    threading.Thread(target=server.serve_forever, daemon=True).start()

    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "raksh_path.api.app:app", "--port", str(PORT_API), "--no-access-log"],
        env=env,
    )
    page_errors = []

    try:
        for _ in range(100):
            if proc.poll() is not None:
                raise RuntimeError("Backend exited early")
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT_API}/ops/status", timeout=2)
                break
            except Exception:
                time.sleep(0.4)
        else:
            raise RuntimeError("Backend startup timeout")

        # 1. Anonymous denial & unconfigured 503 safeguards
        assert api_call("/routing/health")[0] == 401
        assert api_call("/routing/road", "POST", body={"start": {"lat": 26, "lon": 80}, "end": {"lat": 26.02, "lon": 80.02}})[0] == 401
        tok = api_call("/auth/login", "POST", body={"user_id": "test-alpha-north-one-citizen", "password": password})[1]["access_token"]
        if not args.live:
            assert api_call("/routing/health", token=tok)[0] == 503
            assert api_call("/routing/road", "POST", token=tok, body={"start": {"lat": 26, "lon": 80}, "end": {"lat": 26.02, "lon": 80.02}})[0] == 503
            print("PASS anonymous denial (401) and unconfigured provider safeguard (503)")
        else:
            h_status, h_body = api_call("/routing/health", token=tok)
            assert h_status == 200 and h_body.get("available") is True and h_body.get("hazard_verified") is False, h_body
            print(f"LIVE /routing/health: status={h_status} body={h_body}")
            time.sleep(2.5)
            probe = json.loads(os.environ["RAKSHAPATH_OSRM_PROBE"])
            r_status, r_body = api_call("/routing/road", "POST", token=tok, body=probe)
            assert r_status == 200 and r_body.get("data_origin") == "road_provider" and r_body.get("hazard_verified") is False, r_body
            routes = r_body["routes"]
            assert 1 <= len(routes) <= 3
            crow = metres(probe["start"]["lat"], probe["start"]["lon"], probe["end"]["lat"], probe["end"]["lon"])
            print(f"LIVE straight_line_m={crow:.1f} routes_returned={len(routes)}")
            for idx, r in enumerate(routes):
                coords = r["geometry"]["coordinates"]
                d0 = metres(probe["start"]["lat"], probe["start"]["lon"], coords[0][1], coords[0][0])
                d1 = metres(probe["end"]["lat"], probe["end"]["lon"], coords[-1][1], coords[-1][0])
                avg_kmh = (r["distance_m"] / r["duration_s"]) * 3.6
                print(
                    f"LIVE route {idx+1}: distance_m={r['distance_m']} duration_s={r['duration_s']} "
                    f"avg_kmh={avg_kmh:.1f} points={len(coords)} start_offset_m={d0:.1f} end_offset_m={d1:.1f} "
                    f"first_coord={coords[0]} last_coord={coords[-1]}"
                )
            print("PASS live /routing/health and POST /routing/road")
            time.sleep(2.5)

        # 2. Browser UI checks (note: Portal.jsx uses build-time VITE_API_BASE_URL; for controlled checks we intercept only API host if needed)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            page = browser.new_page()
            page.set_default_timeout(10000)
            page.on("pageerror", lambda e: page_errors.append(str(e)))
            page.route(
                "**/*",
                lambda r: r.continue_()
                if r.request.url.startswith((f"http://127.0.0.1:{PORT_UI}/", f"http://127.0.0.1:{PORT_API}/", f"ws://127.0.0.1:{PORT_API}/"))
                else r.abort(),
            )
            # Rewrite 8123 -> PORT_API if dist was built for 8123 so isolated port 8125 works cleanly
            page.add_init_script(
                f"""const origFetch = window.fetch;
                window.fetch = (u, o) => origFetch(typeof u === 'string' ? u.replace('127.0.0.1:8123', '127.0.0.1:{PORT_API}') : u, o);"""
            )
            page.goto(f"http://127.0.0.1:{PORT_UI}")
            page.fill("[name=user_id]", "test-alpha-north-one-citizen")
            page.fill("[name=password]", password)
            page.click("text=Sign in")
            page.wait_for_selector("text=Hazard assessment unavailable. Road geometry only.")

            if args.live:
                probe = json.loads(os.environ["RAKSHAPATH_OSRM_PROBE"])
                page.fill("[name=startlat]", str(probe["start"]["lat"]))
                page.fill("[name=startlon]", str(probe["start"]["lon"]))
                page.fill("[name=endlat]", str(probe["end"]["lat"]))
                page.fill("[name=endlon]", str(probe["end"]["lon"]))
                page.click("text=Find roads")
                page.wait_for_selector("text=OSRM 1")
                page.wait_for_selector("canvas")
                if page.get_by_text("OSRM 2").count() > 0:
                    page.click("text=OSRM 2")
                    assert page.get_by_text("OSRM 2").get_attribute("aria-pressed") == "true"
                print("PASS live UI road rendering without interception")
            else:
                for key, val in zip(["startlat", "startlon", "endlat", "endlon"], [26, 80, 26.02, 80.02]):
                    page.fill(f"[name={key}]", str(val))

                # 503 unavailable from real isolated backend
                page.click("text=Find roads")
                page.wait_for_selector("text=Road routing unavailable")
                assert page.locator("canvas").count() == 0

                # Malformed geometry -> UI rejects and renders no canvas
                page.route("**/routing/road", lambda r: r.fulfill(json={"provider": "osrm", "data_origin": "road_provider", "hazard_verified": False, "routes": [{"distance_m": -5, "duration_s": 100, "geometry": {"type": "LineString", "coordinates": [[80, 26]]}}]}))
                page.click("text=Retry")
                page.wait_for_selector("text=Road routing unavailable")
                assert page.locator("canvas").count() == 0

                # Single-route case
                single = [{"distance_m": 3400, "duration_s": 580, "geometry": {"type": "LineString", "coordinates": [[80, 26], [80.02, 26.02]]}}]
                page.unroute("**/routing/road")
                page.route("**/routing/road", lambda r: r.fulfill(json={"provider": "osrm", "data_origin": "road_provider", "hazard_verified": False, "routes": single}))
                page.click("text=Retry")
                page.wait_for_selector("text=OSRM 1")
                assert page.get_by_text("OSRM 2").count() == 0
                page.wait_for_selector("canvas")

                # Multi-route alternative selection
                two = [
                    {"distance_m": 3400, "duration_s": 580, "geometry": {"type": "LineString", "coordinates": [[80, 26], [80.02, 26.02]]}},
                    {"distance_m": 3650, "duration_s": 610, "geometry": {"type": "LineString", "coordinates": [[80, 26], [80.01, 26.015], [80.02, 26.02]]}},
                ]
                page.unroute("**/routing/road")
                page.route("**/routing/road", lambda r: r.fulfill(json={"provider": "osrm", "data_origin": "road_provider", "hazard_verified": False, "routes": two}))
                page.click("text=Find roads")
                page.wait_for_selector("text=OSRM 2")
                page.click("text=OSRM 2")
                assert page.get_by_text("OSRM 2").get_attribute("aria-pressed") == "true"
                print("PASS controlled UI unavailable, malformed, single-route, and alternative selection")

            browser.close()
    finally:
        if proc.poll() is None:
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            proc.wait()

    assert not page_errors, f"Uncaught page errors: {page_errors}"


if __name__ == "__main__":
    main()

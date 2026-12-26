"""Phase 1D local browser test matrix for all 22 roles in alpha/beta, scoping, lifecycle, and snapshot failures."""
import json
import os
import secrets
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import functools
import http.server
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, "backend")
from raksh_path.core.security import ROLES
from raksh_path.api.staging import READS

DATA_DIR = tempfile.mkdtemp(prefix="rp_phase1d_")
PASSWORD = secrets.token_hex(20)
ENV = {k: v for k, v in os.environ.items() if not k.startswith("RAKSHAPATH_")}
ENV.update(
    PYTHONPATH="backend",
    RAKSHAPATH_ENV="staging",
    RAKSHAPATH_DATA_DIR=DATA_DIR,
    RAKSHAPATH_JWT_SECRET=secrets.token_hex(40),
    RAKSHAPATH_CORS_ORIGINS="http://127.0.0.1:5173",
    RAKSHAPATH_TEST_FIXTURES="synthetic",
    RAKSHAPATH_FIXTURE_PASSWORD=PASSWORD,
)

subprocess.run([sys.executable, "-m", "raksh_path.staging_fixtures", "refresh"], env=ENV, check=True)

proc = None


def start_backend():
    global proc
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "raksh_path.api.app:app", "--port", "8123", "--no-access-log"],
        env=ENV,
    )
    for _ in range(100):
        if proc.poll() is not None:
            raise RuntimeError("Backend exited early")
        try:
            urllib.request.urlopen("http://127.0.0.1:8123/ops/status", timeout=2)
            return
        except Exception:
            time.sleep(0.4)
    raise RuntimeError("Backend startup timeout")


def stop_backend():
    global proc
    if proc and proc.poll() is None:
        subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        proc.wait()


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def expected_group(role):
    for path, roles in READS.items():
        if role in roles:
            return path[1:]
    return None


def main():
    server = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 5173),
        functools.partial(QuietHandler, directory="frontend/dist"),
    )
    threading.Thread(target=server.serve_forever, daemon=True).start()
    page_errors = []

    try:
        start_backend()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")

            def new_isolated_page():
                ctx = browser.new_context()
                page = ctx.new_page()
                page.set_default_timeout(10000)
                page.route(
                    "**/*",
                    lambda r: r.continue_()
                    if r.request.url.startswith(("http://127.0.0.1:5173/", "http://127.0.0.1:8123/", "ws://127.0.0.1:8123/"))
                    else r.abort(),
                )
                page.on("pageerror", lambda e: page_errors.append(str(e)))
                return ctx, page

            def login_ui(page, user_id):
                page.goto("http://127.0.0.1:5173")
                page.fill("[name=user_id]", user_id)
                page.fill("[name=password]", PASSWORD)
                page.click("text=Sign in")
                page.wait_for_selector("text=Realtime connected")

            # 1. Full 22-role x 2-org (44 identities) browser matrix
            ctx_m, page_m = new_isolated_page()
            matrix_count = 0
            for org in ("alpha", "beta"):
                for role in ROLES:
                    if matrix_count > 0 and matrix_count % 25 == 0:
                        time.sleep(62)  # respect /auth/login 30/min rate limit
                    uid = f"test-{org}-north-one-{role}"
                    login_ui(page_m, uid)
                    body = page_m.inner_text("body")
                    assert uid in body, f"Missing uid {uid}"
                    grp = expected_group(role)
                    if grp:
                        page_m.wait_for_selector(f"text={grp}-{org}-north-one")
                    else:
                        page_m.wait_for_selector("text=No dashboard dataset available for this role")
                    if role in ("company_admin", "fleet_manager", "safety_officer", "admin"):
                        page_m.wait_for_selector(f"text=Company fleet | {org}")
                    if role in ("transport_officer", "depot_manager", "district_officer", "commander", "gov_admin", "admin"):
                        page_m.wait_for_selector("text=Unavailable (live transport feed not configured)")
                    page_m.click("text=Log out")
                    page_m.wait_for_selector("text=Sign in")
                    matrix_count += 1
            ctx_m.close()
            print(f"PASS 22-role x 2-org browser matrix ({matrix_count} sessions)")

            # 2. Multi-session isolation: same org/region/facility vs diff region vs diff facility vs diff org
            ctx_a1, p_a1 = new_isolated_page()
            ctx_a2, p_a2 = new_isolated_page()
            ctx_reg, p_reg = new_isolated_page()
            ctx_fac, p_fac = new_isolated_page()
            ctx_b, p_b = new_isolated_page()

            login_ui(p_a1, "test-alpha-north-one-fleet_manager")
            login_ui(p_a2, "test-alpha-north-one-fleet_manager")
            login_ui(p_reg, "test-alpha-south-one-fleet_manager")
            login_ui(p_fac, "test-alpha-north-two-fleet_manager")
            login_ui(p_b, "test-beta-north-one-fleet_manager")

            p_a1.wait_for_selector("text=fleet-alpha-north-one")
            p_reg.wait_for_selector("text=fleet-alpha-south-one")
            p_fac.wait_for_selector("text=fleet-alpha-north-two")
            p_b.wait_for_selector("text=fleet-beta-north-one")

            p_a1.click("text=Sync sessions")
            p_a2.wait_for_selector("text=Sync events 1")
            assert "Sync events 0" in p_reg.inner_text("body"), "Cross-region leak!"
            assert "Sync events 0" in p_fac.inner_text("body"), "Cross-facility leak!"
            assert "Sync events 0" in p_b.inner_text("body"), "Cross-org leak!"
            print("PASS multi-session same-org region/facility/org isolation")

            # 3. Reload + Supported session refresh + Map clearing on role change + Logout revocation
            p_a1.reload()
            p_a1.wait_for_selector("text=fleet-alpha-north-one")
            p_a1.wait_for_selector("text=Realtime connected")

            old_token = p_a1.evaluate("sessionStorage.getItem('rp-session')")
            old_refresh = p_a1.evaluate("sessionStorage.getItem('rp-refresh')")
            assert old_token and old_refresh

            p_a1.click("text=Refresh session")
            p_a1.wait_for_timeout(600)
            new_token = p_a1.evaluate("sessionStorage.getItem('rp-session')")
            assert new_token and new_token != old_token, "Session refresh did not rotate access token"
            p_a1.wait_for_selector("text=fleet-alpha-north-one")

            # Draw a road route on map, then switch role -> prove map & cards clear
            for key, val in zip(["startlat", "startlon", "endlat", "endlon"], [26, 80, 26.02, 80.02]):
                p_a1.fill(f"[name={key}]", str(val))
            routes = [
                dict(distance_m=3500, duration_s=600, geometry=dict(type="LineString", coordinates=[[80, 26], [80.01, 26.01], [80.02, 26.02]]))
            ]
            p_a1.route("**/routing/road", lambda r: r.fulfill(json=dict(provider="osrm", data_origin="road_provider", hazard_verified=False, routes=routes)))
            p_a1.click("text=Find roads")
            p_a1.wait_for_selector("text=OSRM 1")
            p_a1.wait_for_selector("canvas")

            p_a1.select_option("select", "citizen")
            p_a1.wait_for_selector("text=No dashboard dataset available for this role")
            assert "fleet-alpha-north-one" not in p_a1.inner_text("body")
            assert p_a1.locator("canvas").count() == 0, "Map canvas did not clear on role change"
            assert p_a1.get_by_text("OSRM 1").count() == 0, "Route button did not clear on role change"

            # Sync on p_a2 (fleet_manager) must NOT arrive at p_a1 (now citizen)
            p_a2.click("text=Sync sessions")
            p_a1.wait_for_timeout(500)
            assert "Sync events 0" in p_a1.inner_text("body"), "Unauthorized sync event arrived after role change"

            # Stale request test: delay /routing/road, then clear/edit form before response arrives
            def slow_route(route):
                time.sleep(0.8)
                route.fulfill(json=dict(provider="osrm", data_origin="road_provider", hazard_verified=False, routes=routes))
            p_a1.unroute("**/routing/road")
            p_a1.route("**/routing/road", slow_route)
            for key, val in zip(["startlat", "startlon", "endlat", "endlon"], [26, 80, 26.02, 80.02]):
                p_a1.fill(f"[name={key}]", str(val))
            p_a1.click("text=Find roads")
            p_a1.fill("[name=startlat]", "26.1")  # triggers onChange -> clear()
            p_a1.wait_for_timeout(1100)
            assert p_a1.get_by_text("OSRM 1").count() == 0, "Stale route response rendered after form change"

            # Logout & revoked access verification
            revoked_token = p_a1.evaluate("sessionStorage.getItem('rp-session')")
            revoked_refresh = p_a1.evaluate("sessionStorage.getItem('rp-refresh')")
            p_a1.click("text=Log out")
            p_a1.wait_for_selector("text=Sign in")
            assert p_a1.evaluate("sessionStorage.getItem('rp-session')") is None
            assert p_a1.evaluate("sessionStorage.getItem('rp-refresh')") is None

            # Verify revoked access & refresh tokens are rejected
            revoked_status = p_a1.evaluate(
                """async ([tok, rt]) => {
                    const r1 = await fetch('http://127.0.0.1:8123/auth/me', { headers: { Authorization: 'Bearer ' + tok } });
                    const r2 = await fetch('http://127.0.0.1:8123/auth/refresh', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({refresh_token: rt}) });
                    return [r1.status, r2.status];
                }""",
                [revoked_token, revoked_refresh],
            )
            assert revoked_status == [401, 401], f"Revoked tokens not rejected: {revoked_status}"
            # Verify expired/invalid token in sessionStorage clears session on reload
            p_a1.evaluate("sessionStorage.setItem('rp-session', 'expired.invalid.token'); sessionStorage.setItem('rp-refresh', 'expired.refresh');")
            p_a1.reload()
            p_a1.wait_for_selector("text=Sign in")
            assert p_a1.evaluate("sessionStorage.getItem('rp-session')") is None
            print("PASS reload, refresh, role-change clear, stale request, logout, expiry & revocation")

            # 4. Snapshot expiry (>300s), missing, malformed, and explicit refresh
            snap_file = Path(DATA_DIR) / "staging-reads.json"
            snap_data = json.loads(snap_file.read_text(encoding="utf8"))
            snap_data["timestamp"] = int(time.time()) - 301
            snap_file.write_text(json.dumps(snap_data), encoding="utf8")
            p_a2.click("text=Reload snapshot")
            p_a2.wait_for_selector("text=Stale snapshot")

            snap_file.write_text("{bad-json", encoding="utf8")
            p_a2.click("text=Reload snapshot")
            p_a2.wait_for_selector("text=Unavailable")

            snap_file.unlink()
            p_a2.click("text=Reload snapshot")
            p_a2.wait_for_selector("text=Unavailable")

            subprocess.run([sys.executable, "-m", "raksh_path.staging_fixtures", "refresh"], env=ENV, check=True)
            p_a2.click("text=Reload snapshot")
            p_a2.wait_for_selector("text=fleet-alpha-north-one")
            print("PASS snapshot expiry (300s), malformed, missing & explicit refresh")

            # 5. Reconnect after backend restart
            stop_backend()
            p_a2.wait_for_selector("text=Realtime connected", state="hidden")
            start_backend()
            p_a2.wait_for_selector("text=Realtime connected", timeout=30000)
            print("PASS backend restart reconnect")

            for ctx in (ctx_a1, ctx_a2, ctx_reg, ctx_fac, ctx_b):
                ctx.close()
            browser.close()
    finally:
        stop_backend()

    assert not page_errors, f"Uncaught page errors: {page_errors}"
    print("ALL PHASE 1D BROWSER MATRIX CHECKS PASSED")


if __name__ == "__main__":
    main()

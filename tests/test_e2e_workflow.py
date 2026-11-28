"""
End-to-End Functional Workflow Test (Priority 9):
Crew submits roadblock report (with photo, GPS coords, timestamp, severity, notes)
-> Backend saves field report & incident in SQLite
-> Officer dashboard receives report.submitted & incident.created via WebSocket
-> Dispatcher claims incident & verifies roadblock
-> Hungarian optimizer recalculates assignment (previous vs updated assignments)
-> Crew receives updated route via WebSocket.
"""
import io
import uuid
from fastapi.testclient import TestClient

from raksh_path.api.app import app

client = TestClient(app)


def _login(user_id: str, role: str, unit_id: str = None) -> str:
    resp = client.post("/auth/token", json={
        "user_id": user_id,
        "role": role,
        "unit_id": unit_id,
    })
    assert resp.status_code == 200
    return resp.json()["access_token"]


def _recv_until(ws, target_types, max_reads=12):
    seen = []
    for _ in range(max_reads):
        msg = ws.receive_json()
        seen.append(msg)
        if msg.get("event_type") in target_types:
            return msg, seen
    raise AssertionError(f"Did not receive any of {target_types}; saw {[m.get('event_type') for m in seen]}")


def test_complete_crew_to_officer_hungarian_to_crew_e2e_workflow():
    crew_tok = _login("crew-e2e-01", "field_crew", unit_id="AMB-01")
    disp_tok = _login("disp-e2e-01", "dispatcher")

    # Connect Officer Dashboard WebSocket and Crew Terminal WebSocket simultaneously
    with client.websocket_connect(f"/ws?token={disp_tok}&region_id=prayagraj") as officer_ws, \
         client.websocket_connect(f"/ws?token={crew_tok}&region_id=prayagraj") as crew_ws:

        off_welcome = officer_ws.receive_json()
        assert off_welcome["event_type"] == "system.connected"
        off_presence = officer_ws.receive_json()
        assert off_presence["event_type"] == "dispatcher.presence"

        crew_welcome = crew_ws.receive_json()
        assert crew_welcome["event_type"] == "system.connected"

        # 1. Crew sends real GPS fix
        gps_res = client.post(
            "/telemetry/gps",
            headers={"Authorization": f"Bearer {crew_tok}"},
            json={
                "unit_id": "AMB-01",
                "region_id": "prayagraj",
                "lat": 25.4460,
                "lon": 81.8440,
                "speed_kph": 34.0,
                "accuracy_m": 12.0,
                "battery_pct": 91.0,
                "connectivity": "4G/Online",
                "crew_status": "en_route",
            },
        )
        assert gps_res.status_code == 200
        assert gps_res.json()["telemetry"]["gps_source"] == "device_gps"

        gps_ws_evt, _ = _recv_until(officer_ws, {"crew.location_updated"})
        assert gps_ws_evt["payload"]["unit_id"] == "AMB-01"

        # 2. Crew submits roadblock report with photo, GPS coords, timestamp, severity, notes
        png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
        client_rep_id = f"E2E-{uuid.uuid4().hex[:8]}"
        rep_ts = "2026-11-28T14:20:00+00:00"
        rep_resp = client.post(
            "/reports/field",
            headers={"Authorization": f"Bearer {crew_tok}"},
            data={
                "region_id": "prayagraj",
                "reporter_callsign": "AMB-01",
                "report_type": "field_crew_observation",
                "hazard_type": "roadblock",
                "lat": "25.4410",
                "lon": "81.8740",
                "water_depth_cm": "58",
                "vehicle_accessibility": "impassable",
                "severity": "5",
                "description": "Fallen electric pole and 58cm water near Daraganj",
                "client_report_id": client_rep_id,
                "reported_at": rep_ts,
            },
            files={"photo": ("roadblock.png", io.BytesIO(png_bytes), "image/png")},
        )
        assert rep_resp.status_code == 200
        report = rep_resp.json()["report"]
        linked_inc_id = report.get("linked_incident_id")
        assert linked_inc_id is not None
        assert report["created_at"] == rep_ts

        # 3. Backend saved incident -> visible in Officer Command queue
        inc_list = client.get("/incidents?region_id=prayagraj").json()["incidents"]
        assert any(i["id"] == linked_inc_id for i in inc_list)

        # Officer dashboard receives report.submitted and incident.created via WebSocket
        rep_ws_evt, _ = _recv_until(officer_ws, {"report.submitted"})
        assert rep_ws_evt["payload"]["id"] == report["id"]
        inc_ws_evt, _ = _recv_until(officer_ws, {"incident.created"})
        assert inc_ws_evt["payload"]["incident"]["id"] == linked_inc_id

        # 4. Dispatcher claims incident -> Hungarian optimizer assigns unit & hospital
        claim_resp = client.post(
            f"/incidents/{linked_inc_id}/claim",
            headers={"Authorization": f"Bearer {disp_tok}"},
            json={"ttl_minutes": 15},
        )
        assert claim_resp.status_code == 200
        claim_data = claim_resp.json()
        assert claim_data["incident"]["claimed_by"] == "disp-e2e-01"
        assert "reoptimization" in claim_data
        assert len(claim_data["reoptimization"]["updated_assignments"]) >= 1

        # Crew receives updated route via WebSocket
        crew_dispatch_evt, _ = _recv_until(crew_ws, {"dispatch.assigned"})
        rec = crew_dispatch_evt["payload"]["recommendation"]
        assert rec["success"] is True
        assert len(rec["primary_route"]["coordinates"]) >= 2

        # 5. Dispatcher verifies roadblock -> Hungarian re-optimization recalculates route
        verify_resp = client.post(
            f"/reports/field/{report['id']}/verify",
            headers={"Authorization": f"Bearer {disp_tok}"},
            json={"status": "verified", "notes": "Verified photo and coordinates"},
        )
        assert verify_resp.status_code == 200
        v_data = verify_resp.json()
        assert v_data["graph_updated"] is True
        assert "reoptimization" in v_data
        reopt = v_data["reoptimization"]
        assert len(reopt["previous_assignments"]) >= 1
        assert len(reopt["updated_assignments"]) >= 1

        # Crew receives recalculated route over WebSocket
        crew_reopt_evt, _ = _recv_until(crew_ws, {"dispatch.assigned", "dispatch.reoptimized"})
        assert crew_reopt_evt["event_type"] in ("dispatch.assigned", "dispatch.reoptimized")


def test_backend_routing_live_weather_national_and_ops_endpoints():
    # Backend routing endpoint
    route_resp = client.post("/api/route", json={
        "region_id": "prayagraj",
        "origin_lat": 25.4525,
        "origin_lon": 81.8340,
        "dest_lat": 25.4431,
        "dest_lon": 81.8542,
        "vehicle_type": "ambulance",
        "disaster_type": "flood",
    })
    assert route_resp.status_code == 200
    rdata = route_resp.json()
    assert rdata["source"] == "fastapi_backend_router"
    assert len(rdata["safe_corridor"]["coordinates"]) >= 2

    # Live weather & river endpoint (checks source & timestamp cleanly even if external network fails)
    w_resp = client.get("/weather/live?region_id=prayagraj")
    assert w_resp.status_code == 200
    wdata = w_resp.json()
    assert wdata["weather"]["source_id"] == "open_meteo_weather"
    assert wdata["river_discharge"]["source_id"] == "open_meteo_flood"
    assert "last_sync_at" in wdata["weather"]

    # National Basins & Ops Status
    nat = client.get("/national/dashboard")
    assert nat.status_code == 200
    assert len(nat.json()["basins"]) == 8

    ops = client.get("/ops/status")
    assert ops.status_code == 200
    assert ops.json()["api_status"] == "healthy"

"""Tests for Part A-E citizen, routing, hazard suggestion, and crew fixes."""
from fastapi.testclient import TestClient

from raksh_path.api.app import app
from raksh_path.core.road_graph import build_or_load_graph
from raksh_path.core.disaster_types import (
    evaluate_hazard_terrain_plausibility,
    suggest_hazard_from_signals,
)
from raksh_path.core.tracking import live_tracker

client = TestClient(app)


def test_per_city_graphs_for_prayagraj_lucknow_agra():
    coords = {}
    for rid in ("prayagraj", "lucknow", "agra"):
        G = build_or_load_graph(rid)
        assert G.graph.get("graph_source") == "city_road_network"
        assert len(G.nodes) >= 10
        first_node = next(iter(G.nodes(data=True)))[1]
        coords[rid] = (round(first_node["y"], 2), round(first_node["x"], 2))
    assert len(set(coords.values())) == 3


def test_route_geometry_and_step_sums_match():
    for rid, orig, dest in [
        ("prayagraj", (25.4525, 81.8340), (25.4431, 81.8542)),
        ("lucknow", (26.8467, 80.9462), (26.7550, 80.9400)),
        ("agra", (27.1820, 78.0050), (27.1750, 78.0420)),
    ]:
        res = client.post(
            "/api/route",
            json={
                "region_id": rid,
                "origin_lat": orig[0],
                "origin_lon": orig[1],
                "dest_lat": dest[0],
                "dest_lon": dest[1],
                "vehicle_type": "ambulance",
                "disaster_type": "flood",
            },
        )
        assert res.status_code == 200, f"{rid} failed: {res.text}"
        data = res.json()
        assert data["is_road_verified"] is True
        sc = data["safe_corridor"]
        segs = sc["segments"]
        assert len(segs) >= 1
        sum_km = round(sum(s["distance_km"] for s in segs), 2)
        sum_min = round(sum(s["transit_time_min"] for s in segs), 1)
        assert abs(sum_km - sc["total_distance_km"]) <= 0.15
        assert abs(sum_min - sc["estimated_transit_time_min"]) <= 0.5

        # Every coordinate on polyline must belong to graph edges (road-snapped)
        G = build_or_load_graph(rid)
        edge_pts = set()
        for _, _, _, attrs in G.edges(keys=True, data=True):
            for pt in attrs.get("geometry", []):
                edge_pts.add((round(pt[0], 5), round(pt[1], 5)))
        for pt in sc["coordinates"]:
            assert (round(pt[0], 5), round(pt[1], 5)) in edge_pts


def test_out_of_region_route_rejected_cleanly():
    # Agra to Greater Noida (>150 km from Agra graph) must not silently snap
    res = client.post(
        "/api/route",
        json={
            "region_id": "agra",
            "origin_lat": 27.1820,
            "origin_lon": 78.0050,
            "dest_lat": 28.4744,
            "dest_lon": 77.5040,
            "vehicle_type": "ambulance",
        },
    )
    assert res.status_code == 400
    from raksh_path.core.routing import router
    router.switch_region("prayagraj")


def test_hazard_suggest_logic_and_endpoint():
    # Low-signal -> multi-hazard
    low = suggest_hazard_from_signals(
        26.84, 80.94,
        {"id": "lucknow", "name": "Lucknow", "terrain": {"avg_slope_pct": 1.2}},
        weather_obs={"rainfall_mm_h": 0.0, "raw": {"wind_speed_10m_kph": 5.0}},
        river_obs={"discharge_cumecs": 35.0},
        nearby_verified_reports=[],
        device_shaking_confirmed=True,  # weak signal alone must not declare earthquake
    )
    assert low["suggested_hazard"] == "multi-hazard"
    assert low["is_multi_hazard"] is True
    assert 0.0 <= low["confidence"] <= 1.0

    # Implausible landslide on flat Varanasi terrain
    terrain = evaluate_hazard_terrain_plausibility(
        "landslide", {"id": "varanasi", "name": "Varanasi", "terrain": {"avg_slope_pct": 1.1}}
    )
    assert terrain["plausible"] is False
    assert "Unlikely in this area" in terrain["note"]

    # Live API endpoint
    res = client.post("/api/hazard/suggest", json={"region_id": "lucknow", "lat": 26.8467, "lon": 80.9462})
    assert res.status_code == 200
    body = res.json()
    assert "suggested_hazard" in body and "confidence" in body and "sources_used" in body


def test_fleet_units_map_to_correct_profiles_and_crew_rbac():
    fleet_res = client.get("/fleet?region_id=prayagraj")
    assert fleet_res.status_code == 200
    fleet = fleet_res.json().get("fleet", [])
    amb = next((u for u in fleet if u["unit_id"].startswith("AMB")), None)
    assert amb is not None
    assert amb["class_id"] == "ambulance"
    assert amb["safe_wading_depth_m"] >= 0.30

    tok_res = client.post(
        "/auth/token",
        json={"user_id": "crew-01", "role": "field_crew", "display_name": "Rescue Crew AMB-01", "unit_id": "AMB-01"},
    )
    assert tok_res.status_code == 200
    token = tok_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Field crew is rejected on dispatcher/commander endpoints (RBAC)
    mode_res = client.post("/mode", json={"mode": "live"}, headers=headers)
    assert mode_res.status_code == 403

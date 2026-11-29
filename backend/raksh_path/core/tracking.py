"""
Live Vehicle & Rescue Crew GPS Tracking + Route Safety Watchdog (Module 3).
Never fabricates GPS coordinates or ETAs: units without a live GPS fix are
explicitly tagged `gps_source="station_base"` and `live_gps_available=False`.
"""
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional

from raksh_path.core.dispatch import dispatch_engine
from raksh_path.core.routing import router
from raksh_path.core.updater import updater
from raksh_path.db.database import save_crew_telemetry, get_crew_telemetry_history, add_activity_event
from raksh_path.realtime.ws_manager import ws_manager

logger = logging.getLogger("raksh_path.tracking")


class LiveFleetTracker:
    def __init__(self):
        # unit_id -> live telemetry record
        self._live_state: Dict[str, Dict[str, Any]] = {}
        # mission_id -> pending route change confirmation
        self._pending_route_confirmations: Dict[str, Dict[str, Any]] = {}

    def get_enriched_fleet(self, region_id: str) -> List[Dict[str, Any]]:
        if dispatch_engine.region_id != region_id:
            dispatch_engine.switch_region(region_id)

        enriched: List[Dict[str, Any]] = []
        for unit in dispatch_engine.fleet:
            uid = unit["unit_id"]
            live = self._live_state.get(uid)
            item = dict(unit)
            if live:
                item.update({
                    "lat": live["lat"],
                    "lon": live["lon"],
                    "speed_kph": live.get("speed_kph", 0.0),
                    "heading": live.get("heading", 0.0),
                    "accuracy_m": live.get("accuracy_m"),
                    "battery_pct": live.get("battery_pct"),
                    "connectivity": live.get("connectivity", "4G"),
                    "crew_status": live.get("crew_status", item.get("status", "available")),
                    "assigned_incident_id": live.get("assigned_incident_id") or item.get("current_incident_id"),
                    "current_eta_minutes": live.get("current_eta_minutes"),
                    "route_reliability_pct": live.get("route_reliability_pct"),
                    "current_route": live.get("current_route"),
                    "gps_source": "device_gps",
                    "live_gps_available": True,
                    "last_gps_at": live["recorded_at"],
                })
            else:
                item.update({
                    "gps_source": "station_base",
                    "live_gps_available": False,
                    "crew_status": item.get("status", "available"),
                    "assigned_incident_id": item.get("current_incident_id"),
                    "current_eta_minutes": None,
                    "route_reliability_pct": None,
                    "last_gps_at": None,
                })
            enriched.append(item)
        return enriched

    def update_gps(
        self,
        unit_id: str,
        region_id: str,
        lat: float,
        lon: float,
        speed_kph: float = 0.0,
        heading: float = 0.0,
        accuracy_m: Optional[float] = None,
        battery_pct: Optional[float] = None,
        connectivity: str = "4G",
        crew_status: str = "available",
        assigned_incident_id: Optional[str] = None,
        traffic_factor: float = 1.0,
    ) -> Dict[str, Any]:
        if dispatch_engine.region_id != region_id:
            dispatch_engine.switch_region(region_id)

        unit = next((u for u in dispatch_engine.fleet if u["unit_id"] == unit_id), None)
        if not unit:
            raise ValueError(f"Unknown unit_id '{unit_id}' in region '{region_id}'")

        # Update unit position & availability in dispatch engine
        unit["lat"] = lat
        unit["lon"] = lon
        if crew_status in ("available", "en_route", "on_scene", "returning", "offline", "dispatched", "busy"):
            unit["status"] = "available" if crew_status == "available" else (
                "unavailable" if crew_status == "offline" else "dispatched"
            )
        if assigned_incident_id:
            unit["current_incident_id"] = assigned_incident_id

        # Compute real route-based ETA if assigned to an active mission or incident
        eta_minutes: Optional[float] = None
        route_reliability_pct: Optional[float] = None
        current_route: Optional[Dict[str, Any]] = None
        route_safety_alert: Optional[Dict[str, Any]] = None

        mission = None
        for m in updater.active_missions.values():
            if m.get("unit", {}).get("unit_id") == unit_id and m.get("status") == "in_transit":
                mission = m
                break

        target_lat = None
        target_lon = None
        inc_severity = 3
        disaster_type = "flood"
        if mission:
            inc = mission["incident"]
            target_lat, target_lon = inc["lat"], inc["lon"]
            inc_severity = inc.get("severity", 3)
            disaster_type = inc.get("disaster_type", "flood")
            assigned_incident_id = inc["id"]
        elif assigned_incident_id:
            from raksh_path.db.database import get_incident_by_id
            inc = get_incident_by_id(assigned_incident_id)
            if inc:
                target_lat, target_lon = inc["lat"], inc["lon"]
                inc_severity = inc.get("severity", 3)
                disaster_type = inc.get("disaster_type", "flood")

        if target_lat is not None and target_lon is not None:
            if router.region_id != region_id:
                router.switch_region(region_id)
            route_res = router.compute_dual_routes(
                origin_lat=lat,
                origin_lon=lon,
                dest_lat=target_lat,
                dest_lon=target_lon,
                vehicle_class=unit["class_id"],
                start_hour=updater.current_hour,
                scenario_id=updater.active_scenario_id,
                severity=inc_severity,
                disaster_type=disaster_type,
            )
            if route_res.get("success"):
                prim = route_res["primary_route"]
                # Adjust duration with live traffic factor when supplied
                raw_eta = float(prim["total_duration_minutes"])
                eta_minutes = round(raw_eta * float(traffic_factor), 1)
                route_reliability_pct = float(prim["overall_reliability_pct"])
                current_route = {
                    "coordinates": prim["coordinates"],
                    "distance_km": prim["total_distance_km"],
                    "eta_minutes": eta_minutes,
                    "reliability_pct": route_reliability_pct,
                    "max_water_depth_m": prim.get("max_water_depth_m", 0.0),
                }
                if mission and route_reliability_pct < updater.alert_threshold_pct:
                    route_safety_alert = self._handle_unsafe_active_route(
                        mission=mission,
                        unit=unit,
                        new_reliability=route_reliability_pct,
                        alternative=route_res.get("backup_route"),
                    )

        now = datetime.now(timezone.utc).isoformat()
        telemetry_record = {
            "unit_id": unit_id,
            "region_id": region_id,
            "lat": lat,
            "lon": lon,
            "speed_kph": speed_kph,
            "heading": heading,
            "accuracy_m": accuracy_m,
            "battery_pct": battery_pct,
            "connectivity": connectivity,
            "crew_status": crew_status,
            "assigned_incident_id": assigned_incident_id,
            "current_eta_minutes": eta_minutes,
            "route_reliability_pct": route_reliability_pct,
            "current_route": current_route,
            "gps_source": "device_gps",
            "recorded_at": now,
        }
        self._live_state[unit_id] = telemetry_record
        save_crew_telemetry(telemetry_record)

        ws_manager.broadcast_sync(
            event_type="crew.location_updated",
            payload=telemetry_record,
            region_id=region_id,
        )

        return {
            "success": True,
            "telemetry": telemetry_record,
            "route_safety_alert": route_safety_alert,
        }

    def _handle_unsafe_active_route(
        self,
        mission: Dict[str, Any],
        unit: Dict[str, Any],
        new_reliability: float,
        alternative: Optional[Dict[str, Any]],
    ) -> Dict[str, Any]:
        mission_id = mission["mission_id"]
        old_rel = mission.get("current_reliability_pct", 100.0)
        mission["current_reliability_pct"] = new_reliability
        significant = (old_rel - new_reliability >= 20.0) or new_reliability < 50.0

        alert_payload = {
            "mission_id": mission_id,
            "incident_id": mission["incident_id"],
            "unit_id": unit["unit_id"],
            "callsign": unit["callsign"],
            "old_reliability_pct": old_rel,
            "new_reliability_pct": new_reliability,
            "alternative_route": alternative,
            "requires_confirmation": significant,
            "status": "pending_confirmation" if significant else "advisory",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        if significant:
            self._pending_route_confirmations[mission_id] = alert_payload

        ws_manager.broadcast_sync(
            event_type="route.recalculation_alert",
            payload=alert_payload,
            region_id=mission.get("incident", {}).get("region_id"),
        )
        return alert_payload

    def evaluate_all_active_missions_safety(self, reason: str = "Road condition updated") -> List[Dict[str, Any]]:
        """
        Called when a road closure or flood surge occurs: checks all active in-transit
        missions, recalculates reliability, finds alternative routes, and notifies
        dispatcher + crew.
        """
        alerts = []
        for mission_id, mission in list(updater.active_missions.items()):
            if mission.get("status") != "in_transit":
                continue
            unit = mission["unit"]
            inc = mission["incident"]
            res = router.compute_dual_routes(
                origin_lat=unit["lat"],
                origin_lon=unit["lon"],
                dest_lat=inc["lat"],
                dest_lon=inc["lon"],
                vehicle_class=unit["class_id"],
                start_hour=updater.current_hour,
                scenario_id=updater.active_scenario_id,
                severity=inc.get("severity", 3),
                disaster_type=inc.get("disaster_type", "flood"),
            )
            new_rel = res["primary_route"]["overall_reliability_pct"] if res.get("success") else 0.0
            if new_rel < updater.alert_threshold_pct:
                alt = res.get("backup_route") if res.get("success") else mission.get("backup_route")
                alert = self._handle_unsafe_active_route(mission, unit, new_rel, alt)
                alert["trigger_reason"] = reason
                alerts.append(alert)
        return alerts

    def confirm_route_change(self, unit_id: str, mission_id: str, confirmed: bool, actor: str, notes: Optional[str] = None) -> Dict[str, Any]:
        pending = self._pending_route_confirmations.get(mission_id)
        mission = updater.active_missions.get(mission_id)
        if not mission:
            raise ValueError(f"Mission '{mission_id}' not found")
        if confirmed and pending and pending.get("alternative_route"):
            mission["active_route_type"] = "backup"
            mission["primary_route"] = pending["alternative_route"]
        if pending:
            pending["status"] = "confirmed" if confirmed else "declined"
            pending["decided_by"] = actor
            pending["notes"] = notes

        add_activity_event(
            event_type="route_changed",
            actor_id=actor,
            actor_role="field_crew",
            summary=f"Unit {unit_id} {'confirmed' if confirmed else 'declined'} route diversion for {mission_id}",
            region_id=mission.get("incident", {}).get("region_id"),
            incident_id=mission.get("incident_id"),
            payload={"unit_id": unit_id, "mission_id": mission_id, "confirmed": confirmed, "notes": notes},
        )
        ws_manager.broadcast_sync(
            event_type="route.reliability_changed",
            payload={"mission_id": mission_id, "unit_id": unit_id, "confirmed": confirmed, "actor": actor},
            region_id=mission.get("incident", {}).get("region_id"),
        )
        return {"success": True, "mission_id": mission_id, "confirmed": confirmed, "pending": pending}

    def get_pending_confirmations(self) -> List[Dict[str, Any]]:
        return [p for p in self._pending_route_confirmations.values() if p.get("status") == "pending_confirmation"]

    def get_history(self, unit_id: str, limit: int = 50) -> List[Dict[str, Any]]:
        return get_crew_telemetry_history(unit_id, limit=limit)


live_tracker = LiveFleetTracker()

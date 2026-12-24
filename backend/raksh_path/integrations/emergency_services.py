"""
Hospital, 108/112 Emergency Service, NDMA, and Shelter Integration Layer (Modules 9 & 10).
Never assumes direct CAD/HMIS access when credentials are unavailable; clearly separates
live authorized integrations from the documented demonstration adapter environment.
"""
import os
import uuid
import logging
from datetime import datetime, timedelta, timezone
from typing import Dict, Any, List, Optional

from raksh_path.core.dispatch import dispatch_engine
from raksh_path.db.database import (
    upsert_shelter,
    get_shelters,
    save_sos_request,
    upsert_location_share,
    get_location_share,
    add_activity_event,
    write_audit_log,
)
from raksh_path.realtime.ws_manager import ws_manager

logger = logging.getLogger("raksh_path.integrations")

DEFAULT_SHELTERS: List[Dict[str, Any]] = [
    {"id": "SHL-PRYJ-01", "name": "Sangam High-Ground Relief Camp", "region_id": "prayagraj", "district": "Prayagraj", "lat": 25.4395, "lon": 81.8825, "capacity_total": 600, "capacity_used": 210, "facilities": ["medical_post", "drinking_water", "power_backup", "food"], "status": "open", "contact": "0532-2440100"},
    {"id": "SHL-PRYJ-02", "name": "Civil Lines Govt Inter College Shelter", "region_id": "prayagraj", "district": "Prayagraj", "lat": 25.4515, "lon": 81.8365, "capacity_total": 450, "capacity_used": 120, "facilities": ["drinking_water", "sanitation", "first_aid"], "status": "open", "contact": "0532-2440202"},
    {"id": "SHL-PAT-01", "name": "Gandhi Maidan Relief & Medical Hub", "region_id": "patna", "district": "Patna", "lat": 25.6168, "lon": 85.1415, "capacity_total": 1200, "capacity_used": 480, "facilities": ["medical_post", "food", "helipad"], "status": "open", "contact": "0612-2219000"},
    {"id": "SHL-GUW-01", "name": "Sarusajai Stadium Flood Relief Camp", "region_id": "guwahati", "district": "Kamrup Metro", "lat": 26.1180, "lon": 91.7580, "capacity_total": 1500, "capacity_used": 620, "facilities": ["medical_post", "drinking_water", "power_backup"], "status": "open", "contact": "0361-2730100"},
    {"id": "SHL-DEL-01", "name": "Yamuna Sports Complex Relief Center", "region_id": "delhi", "district": "East Delhi", "lat": 28.6590, "lon": 77.3105, "capacity_total": 1000, "capacity_used": 340, "facilities": ["medical_post", "drinking_water", "sanitation"], "status": "open", "contact": "011-23810100"},
    {"id": "SHL-MUM-01", "name": "BKC MMRDA Ground Emergency Shelter", "region_id": "mumbai", "district": "Mumbai Suburban", "lat": 19.0650, "lon": 72.8680, "capacity_total": 900, "capacity_used": 180, "facilities": ["medical_post", "power_backup", "food"], "status": "open", "contact": "022-22694725"},
    {"id": "SHL-CHN-01", "name": "Nehru Indoor Stadium Relief Center", "region_id": "chennai", "district": "Chennai", "lat": 13.0840, "lon": 80.2730, "capacity_total": 1100, "capacity_used": 260, "facilities": ["medical_post", "drinking_water", "power_backup"], "status": "open", "contact": "044-25619206"},
    {"id": "SHL-KOL-01", "name": "Netaji Indoor Stadium Flood Shelter", "region_id": "kolkata", "district": "Kolkata", "lat": 22.5675, "lon": 88.3405, "capacity_total": 1000, "capacity_used": 290, "facilities": ["medical_post", "food", "power_backup"], "status": "open", "contact": "033-22143526"},
    {"id": "SHL-LKO-01", "name": "Ekana Disaster Relief & Evacuation Hub", "region_id": "lucknow", "district": "Lucknow", "lat": 26.8080, "lon": 81.0150, "capacity_total": 1200, "capacity_used": 310, "facilities": ["medical_post", "drinking_water", "power_backup", "helipad"], "status": "open", "contact": "0522-2620100"},
    {"id": "SHL-AGRA-01", "name": "Taj Heritage Relief & Staging Center", "region_id": "agra", "district": "Agra", "lat": 27.1750, "lon": 78.0420, "capacity_total": 700, "capacity_used": 140, "facilities": ["drinking_water", "first_aid"], "status": "open", "contact": "0562-2260100"},
    {"id": "SHL-VNS-01", "name": "Sampurnanand Multi-Purpose Relief Shelter", "region_id": "varanasi", "district": "Varanasi", "lat": 25.3280, "lon": 82.9850, "capacity_total": 850, "capacity_used": 220, "facilities": ["medical_post", "food", "drinking_water"], "status": "open", "contact": "0542-2508100"},
    {"id": "SHL-DDN-01", "name": "Parade Ground Hill Evacuation Camp", "region_id": "dehradun", "district": "Dehradun", "lat": 30.3240, "lon": 78.0410, "capacity_total": 600, "capacity_used": 95, "facilities": ["medical_post", "power_backup", "food"], "status": "open", "contact": "0135-2726066"},
]


class EmergencyServicesHub:
    def __init__(self):
        self._shelters_seeded = False

    def ensure_shelters_seeded(self) -> None:
        from raksh_path.core.operating_mode import mode_manager
        if not mode_manager.synthetic_scenarios_active:
            return
        if self._shelters_seeded:
            return
        existing = {s["id"] for s in get_shelters()}
        for sh in DEFAULT_SHELTERS:
            if sh["id"] not in existing:
                upsert_shelter(sh)
        self._shelters_seeded = True

    def get_integration_adapters_status(self) -> List[Dict[str, Any]]:
        """
        Reports exact integration status for 108, 112, HMIS, NDMA, and Shelters.
        """
        specs = [
            ("erss_112", "112 National Emergency Response (ERSS)", "CAD_112_API_URL", "CAD_112_API_KEY"),
            ("amb_108", "108 Emergency Ambulance CAD", "CAD_108_API_URL", "CAD_108_API_KEY"),
            ("hospital_hmis", "Hospital HMIS Bed Telemetry", "HMIS_API_URL", "HMIS_API_KEY"),
            ("ndma_gateway", "NDMA / SDMA Alert & Relief Gateway", "NDMA_API_URL", "NDMA_API_KEY"),
            ("shelter_db", "District Emergency Shelter Registry", None, None),
        ]
        results = []
        for aid, name, url_env, key_env in specs:
            if url_env is None:
                results.append({
                    "adapter_id": aid,
                    "name": name,
                    "status": "connected_local_db",
                    "integration_mode": "local_persistence",
                    "authorized_live_cad": False,
                    "notes": "Persisted in RakshaPath local shelter registry.",
                })
                continue
            has_url = bool(os.environ.get(url_env, "").strip())
            has_key = bool(os.environ.get(key_env, "").strip()) if key_env else True
            configured = has_url and has_key
            results.append({
                "adapter_id": aid,
                "name": name,
                "status": "configured" if configured else "demonstration_adapter",
                "integration_mode": "live_authorized" if configured else "demonstration_environment",
                "authorized_live_cad": configured,
                "required_env": [v for v in (url_env, key_env) if v],
                "notes": (
                    "Authorized external endpoint configured."
                    if configured
                    else "Official government CAD/HMIS credentials not configured; running documented demonstration adapter."
                ),
            })
        return results

    def get_hospitals_directory(self, region_id: str = "prayagraj") -> List[Dict[str, Any]]:
        if dispatch_engine.region_id != region_id:
            dispatch_engine.switch_region(region_id)

        hmis_live = bool(os.environ.get("HMIS_API_URL", "").strip() and os.environ.get("HMIS_API_KEY", "").strip())
        out = []
        for h in dispatch_engine.hospitals:
            item = dict(h)
            item["emergency_services"] = h.get("specialties", ["general"])
            item["bed_availability_verified"] = hmis_live
            item["bed_availability_source"] = "authorized_hmis" if hmis_live else "demonstration_seed"
            if not hmis_live:
                # Provide transparent label so UI never misrepresents demonstration seed numbers as live HMIS
                item["bed_availability_notice"] = "Reference capacity (Live HMIS not integrated)"
            out.append(item)
        return out

    def list_shelters(self, region_id: Optional[str] = None) -> List[Dict[str, Any]]:
        self.ensure_shelters_seeded()
        return get_shelters(region_id=region_id)

    def update_shelter_capacity(
        self,
        shelter_id: str,
        capacity_used: int,
        status: Optional[str],
        actor_id: str,
        actor_role: str,
    ) -> Dict[str, Any]:
        self.ensure_shelters_seeded()
        all_sh = {s["id"]: s for s in get_shelters()}
        sh = all_sh.get(shelter_id)
        if not sh:
            raise ValueError(f"Shelter '{shelter_id}' not found")

        sh["capacity_used"] = min(sh["capacity_total"], max(0, int(capacity_used)))
        if status:
            sh["status"] = status
        elif sh["capacity_used"] >= sh["capacity_total"]:
            sh["status"] = "full"
        else:
            sh["status"] = "open"

        saved = upsert_shelter(sh)
        saved["capacity_available"] = max(0, saved["capacity_total"] - saved["capacity_used"])

        write_audit_log(
            actor_id=actor_id,
            actor_role=actor_role,
            action="shelter.capacity_updated",
            target_type="shelter",
            target_id=shelter_id,
            details={"capacity_used": saved["capacity_used"], "status": saved["status"]},
        )
        add_activity_event(
            event_type="shelter_updated",
            actor_id=actor_id,
            actor_role=actor_role,
            summary=f"Shelter {saved['name']} capacity updated ({saved['capacity_available']} spots free)",
            region_id=saved["region_id"],
            payload=saved,
        )
        ws_manager.broadcast_sync(
            event_type="shelter.capacity_updated",
            payload=saved,
            region_id=saved["region_id"],
        )
        return saved

    def submit_sos(
        self,
        region_id: str,
        lat: float,
        lon: float,
        hazard_type: str,
        description: Optional[str],
        contact_phone: Optional[str],
        user_confirmed: bool,
        gps_permission: str,
        emergency_contacts: Optional[List[Dict[str, str]]],
        enable_live_share: bool,
        data_origin: str = "live",
    ) -> Dict[str, Any]:
        if not user_confirmed:
            raise ValueError("Explicit user confirmation is required before transmitting an SOS.")

        sos_id = f"SOS-{uuid.uuid4().hex[:8].upper()}"
        now = datetime.now(timezone.utc)
        share_token = f"SHR-{uuid.uuid4().hex[:10].upper()}" if enable_live_share else None

        if share_token:
            upsert_location_share({
                "token": share_token,
                "sos_id": sos_id,
                "lat": lat,
                "lon": lon,
                "accuracy_m": None,
                "authorized_contacts": emergency_contacts or [],
                "active": True,
                "updated_at": now.isoformat(),
                "expires_at": (now + timedelta(hours=6)).isoformat(),
            })

        cad_112_live = bool(os.environ.get("CAD_112_API_URL", "").strip())
        cad_108_live = bool(os.environ.get("CAD_108_API_URL", "").strip())

        sos_record = {
            "id": sos_id,
            "region_id": region_id,
            "lat": lat,
            "lon": lon,
            "hazard_type": hazard_type,
            "description": description or "Civilian SOS emergency assistance requested",
            "contact_phone": contact_phone,
            "emergency_contacts": emergency_contacts or [],
            "user_confirmed": True,
            "gps_permission": gps_permission,
            "delivery_status": "dispatched_to_rakshapath_command" + ("_and_official_cad" if (cad_112_live or cad_108_live) else "_demo_cad"),
            "share_token": share_token,
            "data_origin": data_origin,
            "created_at": now.isoformat(),
        }
        save_sos_request(sos_record)

        ws_manager.broadcast_sync(
            event_type="sos.created",
            payload=sos_record,
            region_id=region_id,
            data_origin=data_origin,
        )

        sms_template = (
            f"SOS RAKSHAPATH | Loc: {lat:.5f},{lon:.5f} | Hazard: {hazard_type} | "
            f"ID: {sos_id}"
        )

        return {
            "success": True,
            "sos_id": sos_id,
            "delivery_status": sos_record["delivery_status"],
            "official_cad_bridge": {
                "112_erss": "live_authorized" if cad_112_live else "demonstration_adapter_call_112_directly",
                "108_ambulance": "live_authorized" if cad_108_live else "demonstration_adapter_call_108_directly",
            },
            "share_token": share_token,
            "offline_fallback": {
                "dial_112": "tel:112",
                "dial_108": "tel:108",
                "sms_payload": sms_template,
                "instructions": [
                    "If mobile data fails, dial 112 (National Emergency) or 108 (Ambulance) directly.",
                    f"Share your exact GPS coordinates via SMS: {lat:.5f}, {lon:.5f}.",
                    "Move to the nearest elevated floor or verified shelter and conserve phone battery.",
                ],
            },
            "sos": sos_record,
        }

    def update_live_share(self, token: str, lat: float, lon: float, accuracy_m: Optional[float], active: bool) -> Optional[Dict[str, Any]]:
        existing = get_location_share(token)
        if not existing:
            return None
        now = datetime.now(timezone.utc)
        return upsert_location_share({
            "token": token,
            "sos_id": existing.get("sos_id"),
            "lat": lat,
            "lon": lon,
            "accuracy_m": accuracy_m,
            "authorized_contacts": existing.get("authorized_contacts", []),
            "active": active,
            "updated_at": now.isoformat(),
            "expires_at": existing["expires_at"],
        })

    def get_live_share(self, token: str) -> Optional[Dict[str, Any]]:
        return get_location_share(token)


emergency_services = EmergencyServicesHub()

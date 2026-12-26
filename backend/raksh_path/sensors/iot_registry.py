"""
IoT & Field Sensor Registry (Module 1).
Supports roadside water-depth sensors, river-level gauges, IoT gateways,
CCTV flood observation nodes, and drone imagery stations.
Detects abnormal rate-of-rise changes, tracks heartbeat staleness, and persists observations.
"""
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional

from raksh_path.db.database import (
    upsert_sensor_node,
    get_sensor_nodes,
    save_sensor_observation,
    get_sensor_observations,
)
from raksh_path.realtime.ws_manager import ws_manager

logger = logging.getLogger("raksh_path.sensors.iot")

DEFAULT_SENSOR_HARDWARE: List[Dict[str, Any]] = [
    {
        "id": "IOT-PRYJ-RIV-01",
        "name": "Sangam Bridge Pier Ultrasonic River Gauge",
        "sensor_type": "river_level",
        "region_id": "prayagraj",
        "basin_id": "ganga",
        "state": "Uttar Pradesh",
        "district": "Prayagraj",
        "lat": 25.4299,
        "lon": 81.8844,
        "gateway_id": "GW-PRYJ-LORA-01",
        "status": "offline",
        "warning_threshold_m": 84.73,
        "danger_threshold_m": 85.73,
        "metadata": {"protocol": "LoRaWAN 868MHz", "hardware": "ESP32-S3 + JSN-SR04T"},
    },
    {
        "id": "IOT-PRYJ-RD-02",
        "name": "Daraganj Underpass Roadside Depth Node",
        "sensor_type": "roadside_water_depth",
        "region_id": "prayagraj",
        "basin_id": "ganga",
        "state": "Uttar Pradesh",
        "district": "Prayagraj",
        "lat": 25.4418,
        "lon": 81.8742,
        "gateway_id": "GW-PRYJ-LORA-01",
        "status": "offline",
        "warning_threshold_m": 0.20,
        "danger_threshold_m": 0.35,
        "metadata": {"protocol": "LoRaWAN 868MHz", "road": "Daraganj Lowland"},
    },
    {
        "id": "IOT-PRYJ-GW-01",
        "name": "Civil Lines Central LoRaWAN Gateway",
        "sensor_type": "iot_gateway",
        "region_id": "prayagraj",
        "basin_id": "ganga",
        "state": "Uttar Pradesh",
        "district": "Prayagraj",
        "lat": 25.4542,
        "lon": 81.8340,
        "gateway_id": "GW-PRYJ-LORA-01",
        "status": "offline",
        "metadata": {"uplink": "4G/Ethernet Dual-Backhaul"},
    },
    {
        "id": "CCTV-DEL-RING-01",
        "name": "Kashmere Gate Ring Road Flood Vision CCTV",
        "sensor_type": "cctv_flood",
        "region_id": "delhi",
        "basin_id": "ganga",
        "state": "Delhi",
        "district": "Central Delhi",
        "lat": 28.6670,
        "lon": 77.2340,
        "gateway_id": "GW-DEL-EDGE-01",
        "status": "offline",
        "warning_threshold_m": 0.25,
        "danger_threshold_m": 0.45,
        "metadata": {"stream_type": "edge_cv_depth_estimator"},
    },
    {
        "id": "DRONE-GUW-SAR-01",
        "name": "Brahmaputra Bharalumukh UAV Flood Survey",
        "sensor_type": "drone_imagery",
        "region_id": "guwahati",
        "basin_id": "brahmaputra",
        "state": "Assam",
        "district": "Kamrup Metro",
        "lat": 26.1750,
        "lon": 91.7310,
        "gateway_id": "GW-GUW-UAV-01",
        "status": "offline",
        "metadata": {"payload": "RGB+SAR Orthomosaic"},
    },
    {
        "id": "IOT-PAT-RIV-01",
        "name": "Gandhi Ghat Ganga Ultrasonic Gauge",
        "sensor_type": "river_level",
        "region_id": "patna",
        "basin_id": "ganga",
        "state": "Bihar",
        "district": "Patna",
        "lat": 25.6225,
        "lon": 85.1710,
        "gateway_id": "GW-PAT-LORA-01",
        "status": "offline",
        "warning_threshold_m": 49.60,
        "danger_threshold_m": 50.52,
        "metadata": {"protocol": "LoRaWAN 868MHz"},
    },
    {
        "id": "IOT-MUM-RD-01",
        "name": "Kurla Mithi River Underpass Depth Sensor",
        "sensor_type": "roadside_water_depth",
        "region_id": "mumbai",
        "basin_id": "godavari",
        "state": "Maharashtra",
        "district": "Mumbai Suburban",
        "lat": 19.0680,
        "lon": 72.8750,
        "gateway_id": "GW-MUM-4G-01",
        "status": "offline",
        "warning_threshold_m": 0.25,
        "danger_threshold_m": 0.45,
        "metadata": {"protocol": "NB-IoT"},
    },
    {
        "id": "IOT-LKO-GOMTI-01",
        "name": "Gomti Barrage Ultrasonic River Gauge",
        "sensor_type": "river_level",
        "region_id": "lucknow",
        "basin_id": "ganga",
        "state": "Uttar Pradesh",
        "district": "Lucknow",
        "lat": 26.8520,
        "lon": 80.9750,
        "gateway_id": "GW-LKO-LORA-01",
        "status": "offline",
        "warning_threshold_m": 110.5,
        "danger_threshold_m": 111.5,
        "metadata": {"protocol": "LoRaWAN 868MHz"},
    },
    {
        "id": "IOT-LKO-RD-02",
        "name": "Shaheed Path Underpass Depth Node",
        "sensor_type": "roadside_water_depth",
        "region_id": "lucknow",
        "basin_id": "ganga",
        "state": "Uttar Pradesh",
        "district": "Lucknow",
        "lat": 26.8080,
        "lon": 81.0050,
        "gateway_id": "GW-LKO-LORA-01",
        "status": "offline",
        "warning_threshold_m": 0.20,
        "danger_threshold_m": 0.35,
        "metadata": {"protocol": "LoRaWAN 868MHz"},
    },
    {
        "id": "IOT-AGRA-YAM-01",
        "name": "Strachey Bridge Yamuna Gauge",
        "sensor_type": "river_level",
        "region_id": "agra",
        "basin_id": "ganga",
        "state": "Uttar Pradesh",
        "district": "Agra",
        "lat": 27.1950,
        "lon": 78.0320,
        "gateway_id": "GW-AGRA-LORA-01",
        "status": "offline",
        "warning_threshold_m": 151.4,
        "danger_threshold_m": 152.4,
        "metadata": {"protocol": "LoRaWAN 868MHz"},
    },
    {
        "id": "IOT-VNS-GHAT-01",
        "name": "Dashashwamedh Ghat Ganga Gauge",
        "sensor_type": "river_level",
        "region_id": "varanasi",
        "basin_id": "ganga",
        "state": "Uttar Pradesh",
        "district": "Varanasi",
        "lat": 25.3070,
        "lon": 83.0105,
        "gateway_id": "GW-VNS-LORA-01",
        "status": "offline",
        "warning_threshold_m": 70.26,
        "danger_threshold_m": 71.26,
        "metadata": {"protocol": "LoRaWAN 868MHz"},
    },
    {
        "id": "IOT-DDN-SLOPE-01",
        "name": "Rispana Valley Rainfall & Runoff Node",
        "sensor_type": "roadside_water_depth",
        "region_id": "dehradun",
        "basin_id": "ganga",
        "state": "Uttarakhand",
        "district": "Dehradun",
        "lat": 30.3165,
        "lon": 78.0322,
        "gateway_id": "GW-DDN-4G-01",
        "status": "offline",
        "warning_threshold_m": 0.25,
        "danger_threshold_m": 0.45,
        "metadata": {"protocol": "4G Telemetry"},
    },
]


class IoTSensorRegistry:
    def __init__(self):
        self._seeded = False

    def ensure_seeded(self) -> None:
        from raksh_path.core.operating_mode import mode_manager
        if not mode_manager.synthetic_scenarios_active:
            return
        if self._seeded:
            return
        existing = {n["id"] for n in get_sensor_nodes()}
        for node in DEFAULT_SENSOR_HARDWARE:
            if node["id"] not in existing:
                upsert_sensor_node(node)
        self._seeded = True

    def list_sensors(self, region_id: Optional[str] = None) -> List[Dict[str, Any]]:
        self.ensure_seeded()
        nodes = get_sensor_nodes(region_id=region_id)
        now = datetime.now(timezone.utc)
        enriched = []
        for n in nodes:
            hb = n.get("last_heartbeat_at")
            computed_status = "offline"
            staleness_sec = None
            if hb:
                try:
                    dt = datetime.fromisoformat(hb.replace("Z", "+00:00"))
                    staleness_sec = max(0, int((now - dt).total_seconds()))
                    if staleness_sec <= 300:
                        computed_status = "online"
                    elif staleness_sec <= 1800:
                        computed_status = "delayed"
                    else:
                        computed_status = "offline"
                except Exception:
                    computed_status = n.get("status", "offline")

            latest = get_sensor_observations(sensor_id=n["id"], limit=1)
            n["computed_status"] = computed_status
            n["staleness_sec"] = staleness_sec
            n["latest_observation"] = latest[0] if latest else None
            enriched.append(n)
        return enriched

    def ingest_observation(
        self,
        sensor_id: str,
        water_level_m: Optional[float] = None,
        water_depth_cm: Optional[float] = None,
        discharge_cumecs: Optional[float] = None,
        rainfall_mm_h: Optional[float] = None,
        source_timestamp: Optional[str] = None,
        quality_flag: str = "ok",
        gateway_id: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
        is_synthetic: bool = False,
    ) -> Dict[str, Any]:
        self.ensure_seeded()
        nodes = {n["id"]: n for n in get_sensor_nodes()}
        node = nodes.get(sensor_id)
        if not node:
            raise ValueError(f"Unknown sensor_id '{sensor_id}'")

        synced_at = datetime.now(timezone.utc).isoformat()
        src_ts = source_timestamp or synced_at

        # Compare against previous observation for abnormal change detection
        prev_list = get_sensor_observations(sensor_id=sensor_id, include_synthetic=not is_synthetic, limit=1)
        abnormal_change = False
        change_rate_m_h: Optional[float] = None

        current_val_m = water_level_m if water_level_m is not None else (
            (water_depth_cm / 100.0) if water_depth_cm is not None else None
        )
        if prev_list and current_val_m is not None:
            prev = prev_list[0]
            prev_m = prev.get("water_level_m")
            if prev_m is None and prev.get("water_depth_cm") is not None:
                prev_m = prev["water_depth_cm"] / 100.0
            if prev_m is not None:
                try:
                    t_curr = datetime.fromisoformat(src_ts.replace("Z", "+00:00"))
                    t_prev = datetime.fromisoformat(prev["source_timestamp"].replace("Z", "+00:00"))
                    dt_hours = max(1 / 60.0, abs((t_curr - t_prev).total_seconds()) / 3600.0)
                except Exception:
                    dt_hours = 0.25
                delta_m = current_val_m - float(prev_m)
                change_rate_m_h = round(delta_m / dt_hours, 3)
                if abs(delta_m) >= 0.20 or abs(change_rate_m_h) >= 0.35:
                    abnormal_change = True

        danger_thresh = node.get("danger_threshold_m")
        if danger_thresh is not None and current_val_m is not None and current_val_m >= float(danger_thresh):
            abnormal_change = True

        # Update node heartbeat & status
        node["status"] = "online"
        node["last_heartbeat_at"] = synced_at
        if gateway_id:
            node["gateway_id"] = gateway_id
        if metadata:
            merged_meta = dict(node.get("metadata") or {})
            merged_meta.update(metadata)
            node["metadata"] = merged_meta
        upsert_sensor_node(node)

        saved = save_sensor_observation({
            "sensor_id": sensor_id,
            "source_id": f"iot:{node['sensor_type']}",
            "region_id": node["region_id"],
            "water_level_m": water_level_m,
            "water_depth_cm": water_depth_cm,
            "discharge_cumecs": discharge_cumecs,
            "rainfall_mm_h": rainfall_mm_h,
            "abnormal_change": abnormal_change,
            "change_rate_m_h": change_rate_m_h,
            "source_timestamp": src_ts,
            "synced_at": synced_at,
            "quality_flag": quality_flag,
            "is_synthetic": is_synthetic,
            "raw": metadata or {},
        })

        ws_manager.broadcast_sync(
            event_type="sensor.observation",
            payload={
                "sensor": node,
                "observation": saved,
                "abnormal_change": abnormal_change,
            },
            region_id=node["region_id"],
            data_origin="simulation" if is_synthetic else "live",
        )
        return {
            "sensor": node,
            "observation": saved,
            "abnormal_change": abnormal_change,
        }


iot_registry = IoTSensorRegistry()

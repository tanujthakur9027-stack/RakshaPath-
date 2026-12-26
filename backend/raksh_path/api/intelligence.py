"""Phase 5 Intelligence, Analytics, Decision Support, Notifications & Reporting.

Provides:
- Explainable dynamic risk assessment (environmental hazards separated from operational pressure)
- Operational analytics & historical trend aggregation (UTC storage, IST display boundaries)
- Transparent human-supervised decision-support recommendations (straight-line only, no road ETA)
- Persistent in-app notification & alert center (deduped, scoped WS, user preferences)
- Aggregated privacy-safe intelligence map layers (no public SOS/tracking exposure)
- Authorized CSV & PDF report exports (CSV formula-injection safe, branded ReportLab PDF)

Never fabricates operational data, never labels missing data or unverified routes as safe,
never claims heuristic scores are validated AI predictions or official forecasts.
"""
import csv
import io
import json
import math
import sqlite3
import statistics
import time
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional, Tuple
from uuid import uuid4
from xml.sax.saxutils import escape as xml_escape

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from raksh_path.api import coordination, live_data, ops_workflows, staging
from raksh_path.core.security import get_current_user

router = APIRouter(prefix="/intel", dependencies=[Depends(get_current_user)])

IST = timezone(timedelta(hours=5, minutes=30))
COMMAND_ROLES = ops_workflows.COMMAND_ROLES
AUDIT_VIEW_ROLES = ops_workflows.AUDIT_VIEW_ROLES
ANALYTICS_ROLES = COMMAND_ROLES | {
    "company_admin", "fleet_manager", "safety_officer",
    "hospital_admin", "hospital_operator", "ambulance_dispatcher",
    "depot_manager", "transport_officer",
}
RESPONDER_ROLES = {"field_crew", "ambulance_crew", "ambulance_dispatcher"}
RESOURCE_ROLES = coordination.RESOURCE_ROLES
EXPORT_REPORT_TYPES = {
    "incident_summary", "response_performance", "resource_utilization",
    "facility_capacity", "regional_summary", "alert_summary", "audit_summary",
}
SEVERITY_ORDER = {"low": 1, "moderate": 2, "high": 3, "critical": 4}
CACHE_TTL_SEC = 30.0
_INTEL_CACHE: Dict[Tuple[Any, ...], Tuple[float, Any]] = {}

METRIC_DEFINITIONS = {
    "timezone_storage": "UTC (ISO-8601)",
    "timezone_reporting": "Asia/Kolkata (IST, UTC+05:30)",
    "response_time_minutes": "Elapsed minutes from incident created_at to first 'acknowledge' history event; excludes incidents without acknowledgement.",
    "resolution_time_minutes": "Elapsed minutes from incident created_at to first 'resolve' history event; excludes unresolved incidents.",
    "resource_utilization_pct": "(reserved + assigned) / (available + reserved + assigned) * 100; excludes 'maintenance' and 'unknown' status resources.",
    "bed_occupancy_pct": "(beds_total - beds_available) / beds_total * 100; operator-entered non-null records only.",
    "shelter_occupancy_pct": "shelter_occupied / shelter_capacity * 100; operator-entered non-null records only.",
    "hotspot_suppression": "0.05-degree (~5.5 km) grid cells; cells with fewer than 2 incidents are suppressed for privacy.",
    "exclusions": "Private GPS tracking trails, private incident messages, demo fixtures, and fabricated records are excluded.",
}


def _conn() -> sqlite3.Connection:
    conn = coordination._conn()
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS intel_notifications (
            id TEXT PRIMARY KEY,
            organization_id TEXT NOT NULL,
            region_id TEXT NOT NULL,
            facility_id TEXT,
            user_id TEXT NOT NULL,
            dedup_key TEXT NOT NULL,
            category TEXT NOT NULL,
            severity TEXT NOT NULL,
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            target_section TEXT,
            is_read INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            UNIQUE(organization_id, user_id, dedup_key)
        );
        CREATE TABLE IF NOT EXISTS intel_notification_prefs (
            user_id TEXT NOT NULL,
            organization_id TEXT NOT NULL,
            min_severity TEXT NOT NULL DEFAULT 'low',
            categories_json TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            PRIMARY KEY(user_id, organization_id)
        );
        CREATE INDEX IF NOT EXISTS idx_ops_inc_scope ON ops_incidents(organization_id, region_id, status, created_at);
        CREATE INDEX IF NOT EXISTS idx_coord_res_scope ON coord_resources(organization_id, region_id, status);
        CREATE INDEX IF NOT EXISTS idx_intel_notif_user ON intel_notifications(organization_id, region_id, user_id, is_read, created_at);
        """
    )
    return conn


def _clear_intel_cache() -> None:
    _INTEL_CACHE.clear()


def _parse_dt(ts: Optional[str]) -> Optional[datetime]:
    if not ts:
        return None
    try:
        dt = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _date_window(range_key: str, start: Optional[str], end: Optional[str]) -> Tuple[datetime, datetime, str]:
    now_utc = datetime.now(timezone.utc)
    now_ist = now_utc.astimezone(IST)
    if range_key == "today":
        start_ist = now_ist.replace(hour=0, minute=0, second=0, microsecond=0)
        return start_ist.astimezone(timezone.utc), now_utc, "today"
    if range_key == "7d":
        return now_utc - timedelta(days=7), now_utc, "7d"
    if range_key == "30d":
        return now_utc - timedelta(days=30), now_utc, "30d"
    if range_key == "custom":
        if not start or not end:
            raise HTTPException(422, "Custom range requires both start and end dates (YYYY-MM-DD)")
        try:
            s_dt = datetime.strptime(start, "%Y-%m-%d").replace(tzinfo=IST)
            e_dt = (datetime.strptime(end, "%Y-%m-%d") + timedelta(days=1)).replace(tzinfo=IST)
        except ValueError as exc:
            raise HTTPException(422, "Invalid date format; expected YYYY-MM-DD") from exc
        if e_dt <= s_dt:
            raise HTTPException(422, "end date must be on or after start date")
        if (e_dt - s_dt).days > 366:
            raise HTTPException(422, "Custom date range cannot exceed 366 days")
        return s_dt.astimezone(timezone.utc), e_dt.astimezone(timezone.utc), "custom"
    raise HTTPException(422, "range must be one of: today, 7d, 30d, custom")


def _safe_csv_cell(value: Any) -> str:
    if value is None:
        return ""
    text = str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + text
    return text


def _classify_score(score: Optional[float]) -> str:
    if score is None:
        return "unknown"
    if score >= 75:
        return "critical"
    if score >= 50:
        return "high"
    if score >= 25:
        return "moderate"
    return "elevated_baseline"


def _compute_stats(values: List[float]) -> Dict[str, Any]:
    if not values:
        return {"avg": None, "median": None, "sample_size": 0, "status": "Insufficient data"}
    return {
        "avg": round(sum(values) / len(values), 2),
        "median": round(float(statistics.median(values)), 2),
        "sample_size": len(values),
        "status": "computed",
    }


def _scope_incidents(
    conn: sqlite3.Connection,
    user: Dict[str, Any],
    org: str,
    reg: str,
    start_dt: Optional[datetime] = None,
    end_dt: Optional[datetime] = None,
    category: Optional[str] = None,
    status: Optional[str] = None,
) -> List[Dict[str, Any]]:
    clauses = ["organization_id=?", "region_id=?"]
    params: List[Any] = [org, reg]
    if user["role"] == "citizen":
        clauses.append("reporter_id=?")
        params.append(user["sub"])
    elif user["role"] in RESPONDER_ROLES and user["role"] not in COMMAND_ROLES:
        clauses.append("(assignee_id=? OR reporter_id=? OR status IN ('verified','assigned','acknowledged'))")
        params.extend([user["sub"], user["sub"]])
    if category:
        clauses.append("category=?")
        params.append(category)
    if status:
        clauses.append("status=?")
        params.append(status)
    rows = conn.execute(
        f"SELECT * FROM ops_incidents WHERE {' AND '.join(clauses)} ORDER BY created_at DESC LIMIT 1000",
        params,
    ).fetchall()
    result = []
    for r in rows:
        item = dict(r)
        if start_dt and end_dt:
            dt = _parse_dt(item.get("created_at"))
            if not dt or not (start_dt <= dt <= end_dt):
                continue
        result.append(item)
    return result


def _load_resources_and_facilities(
    conn: sqlite3.Connection, org: str, reg: str, fac: Optional[str], role: str, resource_type: Optional[str] = None
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    res_clauses = ["organization_id=?", "region_id=?"]
    res_params: List[Any] = [org, reg]
    if resource_type:
        res_clauses.append("resource_type=?")
        res_params.append(resource_type)
    if fac and role not in COMMAND_ROLES and role not in ("company_admin", "gov_admin", "admin"):
        res_clauses.append("(facility_id=? OR facility_id IS NULL)")
        res_params.append(fac)
    resources = [
        dict(r) for r in conn.execute(
            f"SELECT * FROM coord_resources WHERE {' AND '.join(res_clauses)} ORDER BY updated_at DESC LIMIT 500",
            res_params,
        ).fetchall()
    ]
    fac_clauses = ["organization_id=?", "region_id=?"]
    fac_params: List[Any] = [org, reg]
    if fac and role not in COMMAND_ROLES and role not in ("company_admin", "gov_admin", "admin", "citizen"):
        fac_clauses.append("(facility_id=? OR facility_id IS NULL)")
        fac_params.append(fac)
    facilities = [
        dict(r) for r in conn.execute(
            f"SELECT * FROM ops_facilities WHERE {' AND '.join(fac_clauses)} ORDER BY updated_at DESC LIMIT 200",
            fac_params,
        ).fetchall()
    ]
    return resources, facilities


async def _fetch_live_context(lat: float, lon: float) -> Tuple[Optional[Dict[str, Any]], Optional[Dict[str, Any]], List[str]]:
    missing: List[str] = []
    weather_data: Optional[Dict[str, Any]] = None
    hazards_data: Optional[Dict[str, Any]] = None
    try:
        weather_data = await live_data._fetch_weather(lat, lon)
    except Exception:
        missing.append("weather_open_meteo")
    try:
        hazards_data = await live_data._fetch_ndma_hazards()
    except Exception:
        missing.append("hazards_ndma_sachet")
    return weather_data, hazards_data, missing


def _build_risk_payload(
    org: str,
    reg: str,
    incidents: List[Dict[str, Any]],
    resources: List[Dict[str, Any]],
    facilities: List[Dict[str, Any]],
    weather: Optional[Dict[str, Any]],
    hazards: Optional[Dict[str, Any]],
    missing_sources: List[str],
) -> Dict[str, Any]:
    now_iso = ops_workflows._utc_now()
    env_factors: List[Dict[str, Any]] = []
    ops_factors: List[Dict[str, Any]] = []
    env_score = 0.0
    env_inputs = 0

    if weather is not None:
        env_inputs += 1
        rain = float(weather.get("precipitation_mm") or 0.0)
        wind = float(weather.get("wind_speed_kmh") or 0.0)
        vis = weather.get("visibility_m")
        if rain >= 20:
            env_score += 40
            env_factors.append({"factor": "Heavy rainfall", "value": rain, "unit": "mm", "threshold": ">= 20 mm", "impact": 40, "source": "Open-Meteo", "timestamp": weather.get("observed_at")})
        elif rain >= 5:
            env_score += 20
            env_factors.append({"factor": "Moderate rainfall", "value": rain, "unit": "mm", "threshold": ">= 5 mm", "impact": 20, "source": "Open-Meteo", "timestamp": weather.get("observed_at")})
        else:
            env_factors.append({"factor": "Low/no sampled rainfall", "value": rain, "unit": "mm", "threshold": "< 5 mm", "impact": 0, "source": "Open-Meteo", "timestamp": weather.get("observed_at")})
        if wind >= 60:
            env_score += 30
            env_factors.append({"factor": "High wind speed", "value": wind, "unit": "km/h", "threshold": ">= 60 km/h", "impact": 30, "source": "Open-Meteo", "timestamp": weather.get("observed_at")})
        elif wind >= 35:
            env_score += 15
            env_factors.append({"factor": "Elevated wind speed", "value": wind, "unit": "km/h", "threshold": ">= 35 km/h", "impact": 15, "source": "Open-Meteo", "timestamp": weather.get("observed_at")})
        if vis is not None and float(vis) < 1000:
            env_score += 15
            env_factors.append({"factor": "Low visibility", "value": vis, "unit": "m", "threshold": "< 1000 m", "impact": 15, "source": "Open-Meteo", "timestamp": weather.get("observed_at")})

    if hazards is not None:
        env_inputs += 1
        alerts = hazards.get("alerts") or []
        sev_map = {"Extreme": 50, "Severe": 40, "Moderate": 20, "Minor": 10}
        max_alert = max((sev_map.get(a.get("severity"), 10) for a in alerts), default=0)
        if alerts:
            env_score += max_alert
            env_factors.append({
                "factor": f"{len(alerts)} active official NDMA CAP alert(s)",
                "value": len(alerts),
                "unit": "alerts",
                "threshold": ">= 1 active",
                "impact": max_alert,
                "source": "NDMA SACHET (CAP 1.2)",
                "timestamp": hazards.get("fetched_at"),
            })
        else:
            env_factors.append({
                "factor": "No active alerts in sampled NDMA feed",
                "value": 0,
                "unit": "alerts",
                "threshold": "Sampled feed only",
                "impact": 0,
                "source": "NDMA SACHET (CAP 1.2)",
                "timestamp": hazards.get("fetched_at"),
            })

    env_final = min(100.0, env_score) if env_inputs > 0 else None

    # Operational resource pressure (strictly separate from environmental hazard)
    open_incs = [i for i in incidents if i.get("status") not in ("resolved", "closed")]
    crit_open = [i for i in open_incs if i.get("severity") == "critical"]
    high_open = [i for i in open_incs if i.get("severity") == "high"]
    known_res = [r for r in resources if r.get("status") in ("available", "reserved", "assigned")]
    avail_res = [r for r in resources if r.get("status") == "available"]
    ops_score = 0.0
    ops_inputs = 0
    if open_incs:
        ops_inputs += 1
        inc_impact = min(45.0, len(crit_open) * 20.0 + len(high_open) * 10.0 + max(0, len(open_incs) - len(crit_open) - len(high_open)) * 4.0)
        ops_score += inc_impact
        ops_factors.append({
            "factor": "Active unresolved incidents",
            "value": len(open_incs),
            "unit": "incidents",
            "threshold": f"{len(crit_open)} critical, {len(high_open)} high",
            "impact": inc_impact,
            "source": "ops_incidents",
            "timestamp": now_iso,
        })
    if known_res:
        ops_inputs += 1
        ratio_avail = len(avail_res) / len(known_res)
        if ratio_avail <= 0.2:
            ops_score += 35
            ops_factors.append({"factor": "Severe resource depletion", "value": round(ratio_avail * 100, 1), "unit": "% available", "threshold": "<= 20%", "impact": 35, "source": "coord_resources", "timestamp": now_iso})
        elif ratio_avail <= 0.4:
            ops_score += 20
            ops_factors.append({"factor": "Tight resource availability", "value": round(ratio_avail * 100, 1), "unit": "% available", "threshold": "<= 40%", "impact": 20, "source": "coord_resources", "timestamp": now_iso})
    else:
        missing_sources.append("coord_resources_known_status")

    bed_pressure = 0
    for f in facilities:
        bt, ba = f.get("beds_total"), f.get("beds_available")
        sc, so = f.get("shelter_capacity"), f.get("shelter_occupied")
        if bt and bt > 0 and ba is not None:
            ops_inputs += 1
            if ba / bt <= 0.15:
                bed_pressure = max(bed_pressure, 25)
                ops_factors.append({"factor": f"Low bed availability: {f.get('name')}", "value": ba, "unit": f"/{bt} beds", "threshold": "<= 15% free", "impact": 25, "source": "ops_facilities", "timestamp": f.get("updated_at")})
        if sc and sc > 0 and so is not None:
            ops_inputs += 1
            if so / sc >= 0.85:
                bed_pressure = max(bed_pressure, 25)
                ops_factors.append({"factor": f"High shelter occupancy: {f.get('name')}", "value": so, "unit": f"/{sc} capacity", "threshold": ">= 85% full", "impact": 25, "source": "ops_facilities", "timestamp": f.get("updated_at")})
    if not facilities:
        missing_sources.append("ops_facilities")
    ops_score += bed_pressure
    ops_final = min(100.0, ops_score) if ops_inputs > 0 else None

    total_expected = 5  # weather, hazards, incidents, resources, facilities
    present_count = total_expected - len(set(missing_sources))
    completeness = round(max(0.0, min(1.0, present_count / total_expected)), 2)

    recommended_actions: List[str] = []
    if crit_open:
        recommended_actions.append(f"Review {len(crit_open)} open critical incident(s) and confirm human-supervised dispatch.")
    if env_final is not None and env_final >= 50:
        recommended_actions.append("Cross-check active NDMA SACHET official alerts and weather advisories before field deployment.")
    if ops_final is not None and ops_final >= 50:
        recommended_actions.append("Verify resource status updates and consider human-approved redistribution across facilities.")
    if missing_sources:
        recommended_actions.append("Data incomplete: treat unverified areas as 'unknown risk', never as safe.")
    if not recommended_actions:
        recommended_actions.append("Continue monitoring live feeds and operator updates; maintain manual verification.")

    return {
        "organization_id": org,
        "region_id": reg,
        "generated_at": now_iso,
        "method": "transparent_rule_based_heuristic_v1",
        "is_validated_ai_prediction": False,
        "is_official_forecast": False,
        "environmental_hazard": {
            "score": env_final,
            "classification": _classify_score(env_final),
            "contributing_factors": env_factors,
            "coverage": "Point weather + sampled India NDMA CAP RSS feed",
        },
        "operational_resource_pressure": {
            "score": ops_final,
            "classification": _classify_score(ops_final),
            "contributing_factors": ops_factors,
            "coverage": "Authorized organization/region SQLite operational records",
        },
        "data_completeness": completeness,
        "missing_sources": sorted(set(missing_sources)),
        "limitations": [
            "Heuristic thresholds are for human decision-support only and are NOT validated AI predictions or official disaster forecasts.",
            "Missing or unavailable feeds are classified as 'unknown' — never as safe.",
            "Road routing and ETA remain unavailable while dedicated OSRM hosting is deferred.",
        ],
        "recommended_actions": recommended_actions,
    }


@router.get("/risk")
async def get_risk_assessment(
    lat: float = Query(default=26.8467, ge=-90, le=90),
    lon: float = Query(default=80.9462, ge=-180, le=180),
    fresh: bool = Query(default=False),
    user: Dict[str, Any] = Depends(get_current_user),
):
    org, reg, fac = ops_workflows._scope(user)
    cache_key = ("risk", org, reg, fac, user["role"], round(lat, 2), round(lon, 2))
    now_mono = time.monotonic()
    if not fresh and cache_key in _INTEL_CACHE and now_mono - _INTEL_CACHE[cache_key][0] < CACHE_TTL_SEC:
        return _INTEL_CACHE[cache_key][1]
    with _conn() as conn:
        incidents = _scope_incidents(conn, user, org, reg)
        resources, facilities = _load_resources_and_facilities(conn, org, reg, fac, user["role"])
    weather, hazards, missing = await _fetch_live_context(lat, lon)
    payload = _build_risk_payload(org, reg, incidents, resources, facilities, weather, hazards, missing)
    _INTEL_CACHE[cache_key] = (now_mono, payload)
    return payload


def _compute_analytics_payload(
    conn: sqlite3.Connection,
    user: Dict[str, Any],
    range_key: str,
    start: Optional[str],
    end: Optional[str],
    category: Optional[str],
    status: Optional[str],
    resource_type: Optional[str],
) -> Dict[str, Any]:
    org, reg, fac = ops_workflows._scope(user)
    start_dt, end_dt, normalized_range = _date_window(range_key, start, end)
    period_len = max(timedelta(hours=1), end_dt - start_dt)
    prev_start, prev_end = start_dt - period_len, start_dt

    incidents = _scope_incidents(conn, user, org, reg, start_dt, end_dt, category, status)
    prev_incidents = _scope_incidents(conn, user, org, reg, prev_start, prev_end, category, status)
    resources, facilities = _load_resources_and_facilities(conn, org, reg, fac, user["role"], resource_type)

    cat_dist = Counter(i.get("category") or "unknown" for i in incidents)
    status_dist = Counter(i.get("status") or "unknown" for i in incidents)
    sev_dist = Counter(i.get("severity") or "unknown" for i in incidents)
    open_count = sum(1 for i in incidents if i.get("status") not in ("resolved", "closed"))
    resolved_count = sum(1 for i in incidents if i.get("status") in ("resolved", "closed"))

    # Response & resolution times from ops_incident_history
    inc_ids = [i["id"] for i in incidents]
    response_mins: List[float] = []
    resolution_mins: List[float] = []
    if inc_ids:
        placeholders = ",".join("?" for _ in inc_ids)
        hist_rows = conn.execute(
            f"SELECT incident_id, action, timestamp_utc FROM ops_incident_history WHERE incident_id IN ({placeholders}) ORDER BY timestamp_utc ASC",
            inc_ids,
        ).fetchall()
        first_ack: Dict[str, datetime] = {}
        first_res: Dict[str, datetime] = {}
        for h in hist_rows:
            h_dt = _parse_dt(h["timestamp_utc"])
            if not h_dt:
                continue
            if h["action"] == "acknowledge" and h["incident_id"] not in first_ack:
                first_ack[h["incident_id"]] = h_dt
            if h["action"] == "resolve" and h["incident_id"] not in first_res:
                first_res[h["incident_id"]] = h_dt
        for i in incidents:
            c_dt = _parse_dt(i.get("created_at"))
            if not c_dt:
                continue
            if i["id"] in first_ack:
                diff = (first_ack[i["id"]] - c_dt).total_seconds() / 60.0
                if diff >= 0:
                    response_mins.append(diff)
            if i["id"] in first_res:
                diff = (first_res[i["id"]] - c_dt).total_seconds() / 60.0
                if diff >= 0:
                    resolution_mins.append(diff)

    # Pending SOS count (scoped)
    if user["role"] in COMMAND_ROLES:
        pending_sos = conn.execute(
            "SELECT COUNT(*) FROM coord_sos WHERE organization_id=? AND region_id=? AND status='active'",
            (org, reg),
        ).fetchone()[0]
    else:
        pending_sos = conn.execute(
            "SELECT COUNT(*) FROM coord_sos WHERE organization_id=? AND region_id=? AND reporter_id=? AND status='active'",
            (org, reg, user["sub"]),
        ).fetchone()[0]

    # Resource utilization
    res_status = Counter(r.get("status") or "unknown" for r in resources)
    res_by_type = Counter(r.get("resource_type") or "unknown" for r in resources)
    known_denom = res_status["available"] + res_status["reserved"] + res_status["assigned"]
    util_pct = round(((res_status["reserved"] + res_status["assigned"]) / known_denom) * 100.0, 1) if known_denom > 0 else None

    # Facility capacity aggregates (operator-entered non-null only)
    beds_total = sum(int(f["beds_total"]) for f in facilities if f.get("beds_total") is not None)
    beds_available = sum(int(f["beds_available"]) for f in facilities if f.get("beds_available") is not None)
    shelter_cap = sum(int(f["shelter_capacity"]) for f in facilities if f.get("shelter_capacity") is not None)
    shelter_occ = sum(int(f["shelter_occupied"]) for f in facilities if f.get("shelter_occupied") is not None)
    amb_avail = sum(int(f["ambulances_available"]) for f in facilities if f.get("ambulances_available") is not None)

    # Dispatcher / assignee workload (hidden from citizens)
    workload: List[Dict[str, Any]] = []
    if user["role"] in ANALYTICS_ROLES:
        wl_counts = Counter(
            i["assignee_id"] for i in incidents
            if i.get("assignee_id") and i.get("status") not in ("resolved", "closed")
        )
        workload = [{"assignee_id": k, "open_assigned": v} for k, v in wl_counts.most_common(15)]

    # Daily trends (IST day buckets) & 3-day rolling average
    daily_counts: Dict[str, int] = defaultdict(int)
    for i in incidents:
        dt = _parse_dt(i.get("created_at"))
        if dt:
            daily_counts[dt.astimezone(IST).strftime("%Y-%m-%d")] += 1
    sorted_days = sorted(daily_counts.keys())
    trends: List[Dict[str, Any]] = []
    for idx, day in enumerate(sorted_days):
        window_vals = [daily_counts[sorted_days[j]] for j in range(max(0, idx - 2), idx + 1)]
        trends.append({
            "date_ist": day,
            "count": daily_counts[day],
            "rolling_3d_avg": round(sum(window_vals) / len(window_vals), 2),
        })

    # Transparent statistical anomaly check (requires >= 5 days)
    anomalies: List[Dict[str, Any]] = []
    if len(sorted_days) >= 5:
        avg_daily = sum(daily_counts.values()) / len(sorted_days)
        for day in sorted_days:
            cnt = daily_counts[day]
            threshold = max(3.0, 2.0 * avg_daily)
            if cnt > threshold:
                anomalies.append({"date_ist": day, "count": cnt, "threshold": round(threshold, 2), "rule": "count > max(3, 2 * period_daily_avg)"})

    # Privacy-suppressed historical hotspots (0.05° grid, min count 2)
    cell_counts: Counter = Counter()
    for i in incidents:
        if i.get("lat") is not None and i.get("lon") is not None:
            cell = (round(float(i["lat"]) / 0.05) * 0.05, round(float(i["lon"]) / 0.05) * 0.05)
            cell_counts[(round(cell[0], 3), round(cell[1], 3))] += 1
    hotspots = [
        {"lat": c[0], "lon": c[1], "count": n, "aggregation": "0.05deg_grid"}
        for c, n in cell_counts.most_common(20) if n >= 2
    ]

    # Period-over-period comparison
    prev_total = len(prev_incidents)
    cur_total = len(incidents)
    pop_delta_pct = round(((cur_total - prev_total) / prev_total) * 100.0, 1) if prev_total > 0 else None

    return {
        "organization_id": org,
        "region_id": reg,
        "range": normalized_range,
        "period_start_utc": start_dt.isoformat(),
        "period_end_utc": end_dt.isoformat(),
        "period_start_ist": start_dt.astimezone(IST).isoformat(),
        "period_end_ist": end_dt.astimezone(IST).isoformat(),
        "generated_at": ops_workflows._utc_now(),
        "data_origin": "verified_sqlite_operational_records",
        "filters": {"category": category, "status": status, "resource_type": resource_type},
        "summary": {
            "total_incidents": cur_total,
            "previous_period_incidents": prev_total,
            "period_over_period_delta_pct": pop_delta_pct,
            "open_incidents": open_count,
            "resolved_incidents": resolved_count,
            "pending_sos": pending_sos,
        },
        "distributions": {
            "by_category": dict(cat_dist),
            "by_status": dict(status_dist),
            "by_severity": dict(sev_dist),
        },
        "response_time_minutes": _compute_stats(response_mins),
        "resolution_time_minutes": _compute_stats(resolution_mins),
        "resources": {
            "total": len(resources),
            "by_status": dict(res_status),
            "by_type": dict(res_by_type),
            "utilization_pct": util_pct,
            "ambulances_available_resources": sum(1 for r in resources if r.get("resource_type") == "ambulance" and r.get("status") == "available"),
        },
        "facilities": {
            "total_records": len(facilities),
            "beds_total": beds_total if facilities else None,
            "beds_available": beds_available if facilities else None,
            "shelter_capacity": shelter_cap if facilities else None,
            "shelter_occupied": shelter_occ if facilities else None,
            "ambulances_available_reported": amb_avail if facilities else None,
            "data_note": "Operator-entered records only; OSM infrastructure is not included in occupancy/bed counts.",
        },
        "dispatcher_workload": workload,
        "trends": trends,
        "anomalies": anomalies,
        "hotspots": hotspots,
        "forecast_readiness": {
            "enabled": False,
            "status": "Insufficient historical data",
            "reason": "Forecasting requires at least 30 distinct historical days and 30 resolved incidents validated against a baseline using time-separated evaluation.",
        },
        "definitions": METRIC_DEFINITIONS,
    }


@router.get("/analytics")
def get_analytics(
    range: Literal["today", "7d", "30d", "custom"] = Query(default="7d"),
    start: Optional[str] = Query(default=None),
    end: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    resource_type: Optional[str] = Query(default=None),
    fresh: bool = Query(default=False),
    user: Dict[str, Any] = Depends(get_current_user),
):
    org, reg, fac = ops_workflows._scope(user)
    cache_key = ("analytics", org, reg, fac, user["role"], user["sub"], range, start, end, category, status, resource_type)
    now_mono = time.monotonic()
    if not fresh and cache_key in _INTEL_CACHE and now_mono - _INTEL_CACHE[cache_key][0] < CACHE_TTL_SEC:
        return _INTEL_CACHE[cache_key][1]
    with _conn() as conn:
        payload = _compute_analytics_payload(conn, user, range, start, end, category, status, resource_type)
    _INTEL_CACHE[cache_key] = (now_mono, payload)
    return payload


def _build_recommendations(
    conn: sqlite3.Connection, user: Dict[str, Any]
) -> Dict[str, Any]:
    org, reg, fac = ops_workflows._scope(user)
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    incidents = _scope_incidents(conn, user, org, reg)
    resources, facilities = _load_resources_and_facilities(conn, org, reg, fac, user["role"])
    recs: List[Dict[str, Any]] = []

    if user["role"] == "citizen":
        # Citizens only receive personal guidance recommendations
        open_mine = [i for i in incidents if i.get("status") not in ("resolved", "closed")]
        if open_mine:
            recs.append({
                "id": "REC-CIT-OPEN",
                "priority": "moderate",
                "type": "personal_incident_tracking",
                "reason": f"You have {len(open_mine)} open incident report(s).",
                "supporting_data": {"open_count": len(open_mine)},
                "timestamp": now_iso,
                "limitations": "Staging/demo reports do not contact real emergency services.",
                "suggested_action": "Review your incident timeline and keep contact details updated.",
                "requires_human_confirmation": True,
            })
        return {"organization_id": org, "region_id": reg, "generated_at": now_iso, "road_eta_available": False, "recommendations": recs}

    open_incs = [i for i in incidents if i.get("status") not in ("resolved", "closed")]
    avail_resources = [r for r in resources if r.get("status") == "available"]

    for inc in open_incs:
        c_dt = _parse_dt(inc.get("created_at"))
        age_min = round((now - c_dt).total_seconds() / 60.0, 1) if c_dt else 0.0
        if not inc.get("assignee_id") and inc.get("severity") in ("critical", "high"):
            # Suggest nearest compatible available resource (straight-line only)
            needed = coordination._CAPABILITY_MATCH.get(inc.get("category"), set())
            best = None
            best_dist = None
            for r in avail_resources:
                if needed and r.get("resource_type") not in needed:
                    continue
                if r.get("lat") is not None and r.get("lon") is not None:
                    d_km = live_data._haversine_m(inc["lat"], inc["lon"], r["lat"], r["lon"]) / 1000.0
                    if best_dist is None or d_km < best_dist:
                        best_dist = d_km
                        best = r
            recs.append({
                "id": f"REC-UNASGN-{inc['id']}",
                "priority": "critical" if inc.get("severity") == "critical" else "high",
                "type": "unassigned_priority_incident",
                "reason": f"Unassigned {inc.get('severity')} {inc.get('category')} incident open for {age_min} min.",
                "supporting_data": {
                    "incident_id": inc["id"],
                    "age_minutes": age_min,
                    "nearest_compatible_resource": best["id"] if best else None,
                    "nearest_resource_name": best["name"] if best else None,
                    "straight_line_km": round(best_dist, 2) if best_dist is not None else None,
                    "road_eta_available": False,
                },
                "timestamp": now_iso,
                "limitations": "Straight-line distance only; road distance and ETA unavailable (OSRM deferred).",
                "suggested_action": "Dispatcher review and human-confirmed resource assignment.",
                "requires_human_confirmation": True,
            })
        if inc.get("status") in ("reported", "assigned") and age_min >= 15:
            recs.append({
                "id": f"REC-DELAY-{inc['id']}",
                "priority": "high" if inc.get("severity") in ("critical", "high") else "moderate",
                "type": "delayed_acknowledgement",
                "reason": f"Incident {inc['id']} has awaited acknowledgement for {age_min} min (threshold: 15 min).",
                "supporting_data": {"incident_id": inc["id"], "status": inc.get("status"), "age_minutes": age_min},
                "timestamp": now_iso,
                "limitations": "Based on incident created_at timestamp only.",
                "suggested_action": "Check responder availability or escalate to command.",
                "requires_human_confirmation": True,
            })
        if inc.get("severity") in ("critical", "high") and age_min >= 60:
            recs.append({
                "id": f"REC-ESC-{inc['id']}",
                "priority": "critical",
                "type": "escalation_suggestion",
                "reason": f"High/critical incident {inc['id']} remains open after {age_min} min (threshold: 60 min).",
                "supporting_data": {"incident_id": inc["id"], "age_minutes": age_min, "severity": inc.get("severity")},
                "timestamp": now_iso,
                "limitations": "Requires human command confirmation before escalation.",
                "suggested_action": "Review for district/commander escalation.",
                "requires_human_confirmation": True,
            })

    # Resource shortage & stale updates
    known_res = [r for r in resources if r.get("status") in ("available", "reserved", "assigned")]
    if known_res and (len(avail_resources) == 0 or len(avail_resources) / len(known_res) < 0.25):
        recs.append({
            "id": "REC-RES-SHORTAGE",
            "priority": "high",
            "type": "resource_shortage",
            "reason": f"Only {len(avail_resources)} of {len(known_res)} known-status resource(s) are available (< 25%).",
            "supporting_data": {"available": len(avail_resources), "known_total": len(known_res)},
            "timestamp": now_iso,
            "limitations": "Excludes 'unknown' and 'maintenance' resources.",
            "suggested_action": "Review maintenance queue and consider human-approved redistribution.",
            "requires_human_confirmation": True,
        })
    for r in resources:
        u_dt = _parse_dt(r.get("updated_at"))
        if u_dt and (now - u_dt).total_seconds() > 3600:
            recs.append({
                "id": f"REC-STALE-{r['id']}",
                "priority": "low",
                "type": "stale_resource_data",
                "reason": f"Resource '{r['name']}' has not been updated in over 60 minutes.",
                "supporting_data": {"resource_id": r["id"], "last_updated_at": r.get("updated_at")},
                "timestamp": now_iso,
                "limitations": "Stale status must be verified by an operator before dispatch.",
                "suggested_action": "Request operator confirmation of current availability.",
                "requires_human_confirmation": True,
            })

    for f in facilities:
        bt, ba = f.get("beds_total"), f.get("beds_available")
        if bt and bt > 0 and ba is not None and ba / bt <= 0.15:
            recs.append({
                "id": f"REC-BED-{f['facility_key']}",
                "priority": "high",
                "type": "facility_capacity_pressure",
                "reason": f"Facility '{f['name']}' reports only {ba}/{bt} beds available (<= 15%).",
                "supporting_data": {"facility_key": f["facility_key"], "beds_available": ba, "beds_total": bt},
                "timestamp": now_iso,
                "limitations": "Operator-entered capacity; confirm directly before diversion.",
                "suggested_action": "Prepare human-supervised diversion to alternate hospital.",
                "requires_human_confirmation": True,
            })
        sc, so = f.get("shelter_capacity"), f.get("shelter_occupied")
        if sc and sc > 0 and so is not None and so / sc >= 0.85:
            recs.append({
                "id": f"REC-SHELTER-{f['facility_key']}",
                "priority": "high",
                "type": "facility_capacity_pressure",
                "reason": f"Shelter '{f['name']}' is at {so}/{sc} occupancy (>= 85%).",
                "supporting_data": {"facility_key": f["facility_key"], "shelter_occupied": so, "shelter_capacity": sc},
                "timestamp": now_iso,
                "limitations": "Operator-entered occupancy only.",
                "suggested_action": "Identify alternate shelter capacity for overflow.",
                "requires_human_confirmation": True,
            })

    recs.sort(key=lambda x: SEVERITY_ORDER.get(x["priority"], 0), reverse=True)
    return {
        "organization_id": org,
        "region_id": reg,
        "generated_at": now_iso,
        "road_eta_available": False,
        "recommendations": recs[:50],
    }


@router.get("/recommendations")
def get_recommendations(user: Dict[str, Any] = Depends(get_current_user)):
    with _conn() as conn:
        return _build_recommendations(conn, user)


class NotificationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: Literal["incident", "sos", "resource", "disaster_alert", "capacity", "escalation", "message", "system"]
    severity: Literal["low", "moderate", "high", "critical"] = "moderate"
    title: str = Field(min_length=2, max_length=140)
    body: str = Field(min_length=2, max_length=600)
    dedup_key: Optional[str] = Field(default=None, max_length=100)
    target_section: Optional[str] = Field(default="intelligence", max_length=40)


class NotificationPrefsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    min_severity: Literal["low", "moderate", "high", "critical"] = "low"
    categories: List[str] = Field(default_factory=lambda: ["incident", "sos", "resource", "disaster_alert", "capacity", "escalation", "message", "system"])


@router.get("/notifications")
def list_notifications(
    unread_only: bool = Query(default=False),
    severity: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    user: Dict[str, Any] = Depends(get_current_user),
):
    org, reg, _ = ops_workflows._scope(user)
    with _conn() as conn:
        clauses = ["organization_id=?", "region_id=?", "user_id=?"]
        params: List[Any] = [org, reg, user["sub"]]
        if unread_only:
            clauses.append("is_read=0")
        if severity:
            clauses.append("severity=?")
            params.append(severity)
        rows = conn.execute(
            f"SELECT * FROM intel_notifications WHERE {' AND '.join(clauses)} ORDER BY created_at DESC LIMIT ? OFFSET ?",
            (*params, limit, offset),
        ).fetchall()
        unread = conn.execute(
            "SELECT COUNT(*) FROM intel_notifications WHERE organization_id=? AND region_id=? AND user_id=? AND is_read=0",
            (org, reg, user["sub"]),
        ).fetchone()[0]
    return {"unread_count": unread, "notifications": [dict(r) for r in rows]}


@router.post("/notifications")
async def create_notification(payload: NotificationCreate, user: Dict[str, Any] = Depends(get_current_user)):
    if user["role"] not in COMMAND_ROLES:
        raise HTTPException(403, "Only command roles may create operational notifications")
    org, reg, fac = ops_workflows._scope(user)
    now_iso = ops_workflows._utc_now()
    nid = f"NTF-{uuid4().hex[:10].upper()}"
    dedup = payload.dedup_key or f"manual:{nid}"
    with _conn() as conn:
        cur = conn.execute(
            """INSERT OR IGNORE INTO intel_notifications (
                id, organization_id, region_id, facility_id, user_id, dedup_key,
                category, severity, title, body, target_section, is_read, created_at
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (nid, org, reg, fac, user["sub"], dedup, payload.category, payload.severity, payload.title.strip(), payload.body.strip(), payload.target_section, 0, now_iso),
        )
        created = cur.rowcount > 0
        conn.commit()
        row = conn.execute(
            "SELECT * FROM intel_notifications WHERE organization_id=? AND user_id=? AND dedup_key=?",
            (org, user["sub"], dedup),
        ).fetchone()
    if created:
        await staging.broadcast_scoped("intel.notification", org, reg, fac, {"notification_id": nid, "severity": payload.severity, "category": payload.category})
    return {"duplicate": not created, "notification": dict(row)}


@router.post("/notifications/sync")
async def sync_notifications(user: Dict[str, Any] = Depends(get_current_user)):
    """Derive persistent deduped in-app notifications from authorized operational state (no external push)."""
    org, reg, fac = ops_workflows._scope(user)
    now_iso = ops_workflows._utc_now()
    created_count = 0
    with _conn() as conn:
        pref_row = conn.execute(
            "SELECT min_severity, categories_json FROM intel_notification_prefs WHERE user_id=? AND organization_id=?",
            (user["sub"], org),
        ).fetchone()
        min_sev_rank = SEVERITY_ORDER.get(pref_row["min_severity"], 1) if pref_row else 1
        allowed_cats = set(json.loads(pref_row["categories_json"])) if pref_row else None
        recs = _build_recommendations(conn, user)["recommendations"]
        for r in recs[:15]:
            dedup = f"rec:{r['id']}:{now_iso[:10]}"
            nid = f"NTF-{uuid4().hex[:10].upper()}"
            cat = "escalation" if "escalation" in r["type"] else ("capacity" if "capacity" in r["type"] else ("resource" if "resource" in r["type"] else "incident"))
            if SEVERITY_ORDER.get(r["priority"], 1) < min_sev_rank:
                continue
            if allowed_cats is not None and cat not in allowed_cats:
                continue
            cur = conn.execute(
                """INSERT OR IGNORE INTO intel_notifications (
                    id, organization_id, region_id, facility_id, user_id, dedup_key,
                    category, severity, title, body, target_section, is_read, created_at
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (nid, org, reg, fac, user["sub"], dedup, cat, r["priority"], r["type"].replace("_", " ").title(), r["reason"], "intelligence", 0, now_iso),
            )
            created_count += cur.rowcount
        conn.commit()
    if created_count > 0:
        await staging.broadcast_scoped("intel.notification", org, reg, fac, {"synced": created_count})
    return {"synced_new": created_count, "external_channels_enabled": False}


@router.post("/notifications/{notif_id}/read")
def mark_notification_read(notif_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    org, reg, _ = ops_workflows._scope(user)
    with _conn() as conn:
        cur = conn.execute(
            "UPDATE intel_notifications SET is_read=1 WHERE id=? AND organization_id=? AND region_id=? AND user_id=?",
            (notif_id, org, reg, user["sub"]),
        )
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(404, "Notification not found")
    return {"id": notif_id, "is_read": True}


@router.get("/notifications/preferences")
def get_notification_prefs(user: Dict[str, Any] = Depends(get_current_user)):
    org, _, _ = ops_workflows._scope(user)
    with _conn() as conn:
        row = conn.execute(
            "SELECT * FROM intel_notification_prefs WHERE user_id=? AND organization_id=?",
            (user["sub"], org),
        ).fetchone()
    if not row:
        return {
            "min_severity": "low",
            "categories": ["incident", "sos", "resource", "disaster_alert", "capacity", "escalation", "message", "system"],
            "external_channels_enabled": False,
        }
    return {
        "min_severity": row["min_severity"],
        "categories": json.loads(row["categories_json"]),
        "updated_at": row["updated_at"],
        "external_channels_enabled": False,
    }


@router.put("/notifications/preferences")
def update_notification_prefs(payload: NotificationPrefsUpdate, user: Dict[str, Any] = Depends(get_current_user)):
    org, _, _ = ops_workflows._scope(user)
    now_iso = ops_workflows._utc_now()
    with _conn() as conn:
        conn.execute(
            """INSERT INTO intel_notification_prefs (user_id, organization_id, min_severity, categories_json, updated_at)
               VALUES (?,?,?,?,?)
               ON CONFLICT(user_id, organization_id) DO UPDATE SET
                 min_severity=excluded.min_severity,
                 categories_json=excluded.categories_json,
                 updated_at=excluded.updated_at""",
            (user["sub"], org, payload.min_severity, json.dumps(payload.categories), now_iso),
        )
        conn.commit()
    return {"min_severity": payload.min_severity, "categories": payload.categories, "updated_at": now_iso, "external_channels_enabled": False}


@router.get("/map-layers")
async def get_map_layers(
    lat: float = Query(default=26.8467, ge=-90, le=90),
    lon: float = Query(default=80.9462, ge=-180, le=180),
    status: Optional[str] = Query(default=None),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """Authorized, privacy-preserving selectable map layers. Never exposes private SOS or live GPS tracking."""
    org, reg, fac = ops_workflows._scope(user)
    with _conn() as conn:
        incidents = _scope_incidents(conn, user, org, reg, status=status)
        resources, facilities = _load_resources_and_facilities(conn, org, reg, fac, user["role"])
    weather, hazards, missing = await _fetch_live_context(lat, lon)

    is_cmd = user["role"] in COMMAND_ROLES
    inc_layer = [
        {
            "id": i["id"],
            "category": i["category"],
            "severity": i["severity"],
            "status": i["status"],
            "title": i["title"],
            "lat": i["lat"] if is_cmd else round(float(i["lat"]), 2),
            "lon": i["lon"] if is_cmd else round(float(i["lon"]), 2),
            "precision": "exact_authorized" if is_cmd else "coarsened_0.01deg",
            "updated_at": i["updated_at"],
        }
        for i in incidents
        if not (i.get("title", "").startswith("SOS:") and not is_cmd)
    ]

    cell_counts: Counter = Counter()
    for i in incidents:
        if i.get("lat") is not None and i.get("lon") is not None:
            cell_counts[(round(round(float(i["lat"]) / 0.05) * 0.05, 3), round(round(float(i["lon"]) / 0.05) * 0.05, 3))] += 1
    hotspots = [{"lat": c[0], "lon": c[1], "count": n} for c, n in cell_counts.most_common(30) if n >= 2]

    res_layer = []
    if user["role"] in (COMMAND_ROLES | RESOURCE_ROLES):
        res_layer = [
            {
                "id": r["id"],
                "name": r["name"],
                "resource_type": r["resource_type"],
                "status": r["status"],
                "lat": r["lat"],
                "lon": r["lon"],
                "updated_at": r["updated_at"],
            }
            for r in resources if r.get("lat") is not None and r.get("lon") is not None
        ]

    return {
        "organization_id": org,
        "region_id": reg,
        "generated_at": ops_workflows._utc_now(),
        "missing_sources": missing,
        "privacy_notice": "Individual SOS locations and live responder GPS trails are excluded from shared map layers.",
        "layers": {
            "incidents": {"source": "ops_incidents", "count": len(inc_layer), "items": inc_layer},
            "hotspots": {"source": "aggregated_0.05deg_grid", "min_cluster_size": 2, "count": len(hotspots), "items": hotspots},
            "facilities": {"source": "ops_facilities", "count": len(facilities), "items": facilities},
            "resources": {"source": "coord_resources", "count": len(res_layer), "items": res_layer},
            "alerts": {
                "source": "NDMA SACHET (CAP 1.2)",
                "available": hazards is not None,
                "count": len((hazards or {}).get("alerts") or []),
                "items": (hazards or {}).get("alerts") or [],
            },
            "weather": {
                "source": "Open-Meteo",
                "available": weather is not None,
                "data": weather,
            },
        },
    }


def _render_pdf(title: str, subtitle: str, headers: List[str], rows: List[List[Any]], limitations: List[str]) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=14 * mm, bottomMargin=14 * mm)
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("RPTitle", parent=styles["Heading1"], textColor=colors.HexColor("#1E3A8A"), fontSize=15)
    meta_style = ParagraphStyle("RPMeta", parent=styles["Normal"], textColor=colors.HexColor("#334155"), fontSize=8.5, spaceAfter=6)
    elements: List[Any] = [
        Paragraph(f"RakshaPath — {xml_escape(title)}", title_style),
        Paragraph(xml_escape(subtitle), meta_style),
        Spacer(1, 4 * mm),
    ]
    safe_rows = [[str(c)[:55] if c is not None else "" for c in r] for r in rows[:100]]
    if not safe_rows:
        safe_rows = [["No records for selected period/scope."] + [""] * max(0, len(headers) - 1)]
    data = [headers] + safe_rows
    table = Table(data, repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A8A")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5),
        ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#CBD5E1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    elements.append(table)
    elements.append(Spacer(1, 5 * mm))
    elements.append(Paragraph("<b>Limitations &amp; Data Governance</b>", styles["Heading4"]))
    for lim in limitations:
        elements.append(Paragraph(f"- {xml_escape(lim)}", meta_style))
    doc.build(elements)
    return buf.getvalue()


@router.get("/export/{report_type}")
async def export_report(
    report_type: str,
    format: Literal["csv", "pdf"] = Query(default="csv"),
    range: Literal["today", "7d", "30d", "custom"] = Query(default="7d"),
    start: Optional[str] = Query(default=None),
    end: Optional[str] = Query(default=None),
    user: Dict[str, Any] = Depends(get_current_user),
):
    if report_type not in EXPORT_REPORT_TYPES:
        raise HTTPException(404, f"Unknown report type: {report_type}")
    if report_type == "audit_summary" and user["role"] not in AUDIT_VIEW_ROLES:
        raise HTTPException(403, "Role not authorized to export audit summaries")
    if user["role"] == "citizen" and report_type != "incident_summary":
        raise HTTPException(403, "Citizens may only export their own incident summary")

    org, reg, fac = ops_workflows._scope(user)
    start_dt, end_dt, norm_range = _date_window(range, start, end)
    now_iso = ops_workflows._utc_now()
    headers: List[str] = []
    rows: List[List[Any]] = []
    title = report_type.replace("_", " ").title()

    with _conn() as conn:
        if report_type == "incident_summary":
            items = _scope_incidents(conn, user, org, reg, start_dt, end_dt)
            headers = ["ID", "Category", "Severity", "Status", "Title", "Created UTC", "Updated UTC"]
            rows = [[i["id"], i["category"], i["severity"], i["status"], i["title"], i["created_at"], i["updated_at"]] for i in items]
        elif report_type == "response_performance":
            a = _compute_analytics_payload(conn, user, norm_range, start, end, None, None, None)
            headers = ["Metric", "Value", "Sample/Note"]
            rows = [
                ["Total Incidents", a["summary"]["total_incidents"], norm_range],
                ["Open Incidents", a["summary"]["open_incidents"], "unresolved"],
                ["Resolved Incidents", a["summary"]["resolved_incidents"], "resolved or closed"],
                ["Avg Response (min)", a["response_time_minutes"]["avg"], a["response_time_minutes"]["status"]],
                ["Median Response (min)", a["response_time_minutes"]["median"], f"n={a['response_time_minutes']['sample_size']}"],
                ["Avg Resolution (min)", a["resolution_time_minutes"]["avg"], a["resolution_time_minutes"]["status"]],
                ["Median Resolution (min)", a["resolution_time_minutes"]["median"], f"n={a['resolution_time_minutes']['sample_size']}"],
            ]
        elif report_type == "resource_utilization":
            resources, _ = _load_resources_and_facilities(conn, org, reg, fac, user["role"])
            headers = ["ID", "Name", "Type", "Status", "Data Origin", "Updated UTC"]
            rows = [[r["id"], r["name"], r["resource_type"], r["status"], r["data_origin"], r["updated_at"]] for r in resources]
        elif report_type == "facility_capacity":
            _, facilities = _load_resources_and_facilities(conn, org, reg, fac, user["role"])
            headers = ["Facility", "Type", "Status", "Beds Total", "Beds Available", "Shelter Cap", "Shelter Occ", "Updated UTC"]
            rows = [[f["name"], f["facility_type"], f["operational_status"], f["beds_total"], f["beds_available"], f["shelter_capacity"], f["shelter_occupied"], f["updated_at"]] for f in facilities]
        elif report_type == "regional_summary":
            a = _compute_analytics_payload(conn, user, norm_range, start, end, None, None, None)
            headers = ["Region", "Total Incidents", "Open", "Pending SOS", "Resource Util %", "Forecast Status"]
            rows = [[reg, a["summary"]["total_incidents"], a["summary"]["open_incidents"], a["summary"]["pending_sos"], a["resources"]["utilization_pct"], a["forecast_readiness"]["status"]]]
        elif report_type == "audit_summary":
            audit_rows = conn.execute(
                "SELECT id, actor_role, action, target_type, target_id, timestamp_utc FROM ops_audit_log WHERE organization_id=? AND region_id=? ORDER BY id DESC LIMIT 200",
                (org, reg),
            ).fetchall()
            headers = ["Log ID", "Actor Role", "Action", "Target Type", "Target ID", "Timestamp UTC"]
            rows = [[r["id"], r["actor_role"], r["action"], r["target_type"], r["target_id"], r["timestamp_utc"]] for r in audit_rows]
        elif report_type == "alert_summary":
            _, hazards, _ = await _fetch_live_context(26.8467, 80.9462)
            alerts = (hazards or {}).get("alerts") or []
            headers = ["Identifier", "Severity", "Event", "Area", "Source"]
            rows = [[a.get("identifier"), a.get("severity"), a.get("event"), a.get("area_desc"), "NDMA SACHET (CAP 1.2)"] for a in alerts]

    limitations = [
        "Private GPS coordinates, incident chat messages, credentials, and tokens are excluded from exports.",
        "Metrics reflect authorized SQLite operational records and sampled public feeds; missing values remain blank/unknown.",
        f"Reporting window: {start_dt.astimezone(IST).strftime('%Y-%m-%d %H:%M IST')} to {end_dt.astimezone(IST).strftime('%Y-%m-%d %H:%M IST')}.",
        "Road routing and ETA remain unavailable while dedicated OSRM hosting is deferred.",
    ]

    if format == "csv":
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(["# RakshaPath Report", _safe_csv_cell(title), f"Generated: {now_iso}", f"Org: {org}", f"Region: {reg}", f"Range: {norm_range}"])
        writer.writerow([_safe_csv_cell(h) for h in headers])
        for row in rows:
            writer.writerow([_safe_csv_cell(c) for c in row])
        return Response(
            content=out.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="rakshapath_{report_type}_{norm_range}.csv"', "Cache-Control": "no-store"},
        )

    subtitle = f"Org: {org} | Region: {reg} | Range: {norm_range} | Generated: {now_iso} (UTC)"
    pdf_bytes = _render_pdf(title, subtitle, headers, rows, limitations)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="rakshapath_{report_type}_{norm_range}.pdf"', "Cache-Control": "no-store"},
    )

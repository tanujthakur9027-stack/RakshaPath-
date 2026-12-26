"""
RakshaPath 3.0 - FastAPI Application, WebSockets & REST Endpoints.
Preserves all existing RakshaPath 1.0/2.0 capabilities while integrating live sensors,
WebSocket real-time sync, live crew GPS tracking, collaborative command centre,
verified crew media reporting, Hungarian dynamic re-optimization, multi-disaster
registry, predictive route alerts, civilian safety/SOS, hospital/112/108 adapters,
national river basin monitoring, and simulation-to-live isolation.
"""
import os
import asyncio
import uuid
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any, List, Optional

from fastapi import (
    FastAPI,
    HTTPException,
    Query,
    Depends,
    Request,
    WebSocket,
    WebSocketDisconnect,
    UploadFile,
    File,
    Form,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from raksh_path.config import (
    SCENARIOS_CONFIG,
    DATA_DIR,
    DEFAULT_REGION_ID,
    APP_ENV,
    BUILD_SHA,
    CORS_ORIGINS,
    validate_runtime_config,
)
from raksh_path.regions import region_manager
from raksh_path.core.road_graph import graph_nodes_to_geojson_features
from raksh_path.core.flood_model import flood_model
from raksh_path.core.vehicle_profiles import vehicle_manager
from raksh_path.core.routing import router, get_scenario_conditions_at_time
from raksh_path.core.dispatch import dispatch_engine
from raksh_path.core.updater import updater
from raksh_path.core.disaster_types import DISASTER_CATALOG, evaluate_multi_hazard_edge, hazard_registry
from raksh_path.core.security import (
    ROLES,
    UPLOAD_DIR,
    USER_STORE,
    append_chained_audit,
    authenticate_user,
    create_access_token,
    create_refresh_token,
    get_chained_audit_logs,
    get_current_user,
    get_optional_user,
    get_permissions_for_role,
    hash_password,
    normalize_role,
    require_roles,
    enforce_rate_limit,
    validate_and_save_upload,
    verify_audit_chain,
    verify_refresh_token,
)
from raksh_path.core.operating_mode import mode_manager
from raksh_path.core.tracking import live_tracker
from raksh_path.core.reporting import submit_field_report, verify_field_report, list_reports, list_ml_feedback
from raksh_path.core.command_center import (
    claim_incident,
    release_incident,
    update_incident_priority,
    resolve_incident,
    get_command_center_state,
)
from raksh_path.core.route_alerts import evaluate_predictive_route_alerts
from raksh_path.core.national_monitor import build_national_dashboard, get_basin_drilldown
from raksh_path.integrations.emergency_services import emergency_services
from raksh_path.sensors.adapters import adapter_registry
from raksh_path.sensors.iot_registry import iot_registry
from raksh_path.realtime.ws_manager import ws_manager
from raksh_path.db.database import (
    init_db,
    save_incident,
    get_all_incidents,
    get_incident_by_id,
    get_audit_logs,
    get_activity_feed,
    get_assignment_history,
    record_assignment_history,
    add_activity_event,
    write_audit_log,
    get_sensor_observations,
)
from raksh_path.db.models import (
    AuthLoginRequest,
    OperatingModeRequest,
    IncidentCreate,
    IncidentClaimRequest,
    IncidentPriorityRequest,
    IncidentResolveRequest,
    ScenarioAdvanceRequest,
    ScenarioSelectRequest,
    BlockedRoadReportRequest,
    OverrideDispatchRequest,
    ReoptimizationDecisionRequest,
    CrewGPSUpdateRequest,
    RouteChangeConfirmationRequest,
    FieldReportVerifyRequest,
    SensorIngestRequest,
    ShelterUpdateRequest,
    CivilianSOSRequest,
    LocationShareUpdateRequest,
)

logger = logging.getLogger("raksh_path.api")

_WORKER_STATUS: Dict[str, Any] = {
    "running": False,
    "last_cycle_at": None,
    "cycles_completed": 0,
    "last_error": None,
}


async def _background_sensor_sync_loop() -> None:
    if mode_manager.environment == "staging":
        return
    _WORKER_STATUS["running"] = True
    try:
        while True:
            await asyncio.sleep(300)
            try:
                reg = region_manager.get_region(dispatch_engine.region_id)
                center = reg.get("center", {"lat": 25.4358, "lon": 81.8463})
                await adapter_registry.sync_region(dispatch_engine.region_id, center["lat"], center["lon"])
                _WORKER_STATUS["last_cycle_at"] = datetime.now(timezone.utc).isoformat()
                _WORKER_STATUS["cycles_completed"] += 1
            except Exception as exc:
                _WORKER_STATUS["last_error"] = str(exc)
    except asyncio.CancelledError:
        _WORKER_STATUS["running"] = False


@asynccontextmanager
async def lifespan(application: FastAPI):
    validate_runtime_config()
    init_db()
    if mode_manager.environment == "staging":
        yield
        return
    iot_registry.ensure_seeded()
    emergency_services.ensure_shelters_seeded()
    if not flood_model.load() and mode_manager.synthetic_scenarios_active:
        logger.info("Training initial flood model on startup...")
        flood_model.train_and_evaluate(n_samples=2500)
    worker_task = asyncio.create_task(_background_sensor_sync_loop())
    logger.info("RakshaPath 3.0 API initialized successfully.")
    try:
        yield
    finally:
        worker_task.cancel()
        try:
            await worker_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="Raksh Path API",
    description="Predictive Emergency Routing, Live Sensor & Collaborative Dispatch Platform for India (RakshaPath 3.0)",
    version="3.0.0",
    lifespan=lifespan,
)

from raksh_path.api import coordination, intelligence, live_data, ops_workflows, road, staging

app.include_router(road.router)
app.include_router(live_data.router)
app.include_router(ops_workflows.router)
app.include_router(coordination.router)
app.include_router(intelligence.router)

# Scenario-backed endpoints have no validated live provider yet.
_SCENARIO_PATHS = {
    "/routes", "/api/route", "/api/v1/mountain/trails", "/api/v1/coastal/evacuation",
    "/api/v1/routes/risk", "/api/v1/routes/alternatives", "/api/v1/vehicles/accessibility",
    "/api/v1/zones/risk", "/api/v1/transport/route-assessment", "/simulation/results",
}
_STAGING_PATHS = {
    "/routing/road", "/routing/health",
    "/live/weather", "/live/hazards", "/live/route-risk",
    "/live/facilities", "/live/transport", "/live/health",
    "/", "/healthz", "/readyz", "/ops/status", "/mode", "/auth/login", "/auth/register", "/auth/me", "/auth/logout",
    "/auth/refresh", "/auth/switch-role", "/shares", "/vehicles", "/regions",
    "/api/v1/company/dashboard", "/api/v1/transport/dashboard",
}


@app.middleware("http")
async def add_security_headers(request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "geolocation=(self), camera=(), microphone=()")
    return response


@app.middleware("http")
async def enforce_release_boundaries(request, call_next):
    path = request.url.path.rstrip("/") or "/"
    if mode_manager.environment == "staging" and path in staging.READS:
        return await asyncio.to_thread(staging.read_snapshot, request, path)
    if mode_manager.requires_live_only() and path in _SCENARIO_PATHS:
        return JSONResponse({"detail": "Verified live data unavailable"}, status_code=503)
    if mode_manager.environment == "staging" and path not in _STAGING_PATHS and not path.startswith(("/shares/", "/ops/incidents", "/ops/facilities", "/ops/audit", "/coord/", "/intel/")):
        return JSONResponse({"detail": "Disabled in isolated staging"}, status_code=403)
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from raksh_path.api.v1_router import v1_router
app.include_router(v1_router)


@app.get("/healthz")
def healthz():
    return {"status": "ok", "environment": APP_ENV, "build_sha": BUILD_SHA}


@app.get("/readyz")
def readyz():
    try:
        with ops_workflows._conn() as conn:
            conn.execute("SELECT 1").fetchone()
        return {"status": "ready", "db": "ok", "environment": APP_ENV, "build_sha": BUILD_SHA}
    except Exception:
        return JSONResponse({"status": "unavailable", "db": "error"}, status_code=503)


@app.get("/")
def root():
    return {
        "app": "Raksh Path",
        "version": "3.0.0",
        "environment": APP_ENV,
        "build_sha": BUILD_SHA,
        "description": "Predictive Emergency Routing & Real-Time Collaborative Disaster Response Platform",
        "pilot_region": "Prayagraj, Uttar Pradesh, India",
        "operating_mode": mode_manager.mode,
        "docs_url": "/docs",
    }


# ----------------- AUTHENTICATION & SECURITY (MODULE 13) -----------------

def _mask_integrations(items: List[Dict[str, Any]], is_admin: bool) -> List[Dict[str, Any]]:
    if is_admin:
        return items
    masked = []
    for item in items:
        copy = dict(item)
        if "required_env" in copy:
            copy["required_env"] = "Not configured (admin view only)" if copy.get("status") != "connected_local_db" else None
        masked.append(copy)
    return masked


def _compute_live_preflight() -> Dict[str, Any]:
    adapters = adapter_registry.list_health()
    sensors = iot_registry.list_sensors()
    integrations = emergency_services.get_integration_adapters_status()
    feeds_connected = sum(1 for a in adapters if a.get("status") == "connected")
    sensors_online = sum(1 for s in sensors if s.get("computed_status") in ("online", "delayed"))
    adapters_live = sum(1 for i in integrations if i.get("authorized_live_cad"))
    jwt_configured = bool(os.environ.get("RAKSHAPATH_JWT_SECRET"))
    gaps: List[str] = []
    if feeds_connected == 0:
        gaps.append("No official external weather/river feeds connected (0 connected)")
    if sensors_online == 0:
        gaps.append("No hardware IoT/gauge sensors online (0 online)")
    if adapters_live == 0:
        gaps.append("112/108/HMIS/NDMA adapters are in demonstration_environment")
    if not jwt_configured:
        gaps.append("RAKSHAPATH_JWT_SECRET environment variable is not set")
    return {
        "ready": len(gaps) == 0,
        "feeds_connected": feeds_connected,
        "sensors_online": sensors_online,
        "adapters_live": adapters_live,
        "jwt_secret_configured": jwt_configured,
        "demo_accounts_disabled_in_live": True,
        "gaps": gaps,
    }


def _ensure_registered_users_table(conn) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS registered_users (
            user_id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            role TEXT NOT NULL,
            organization_id TEXT NOT NULL,
            jurisdiction_id TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )


def _load_registered_user(user_id: str) -> None:
    if user_id in USER_STORE:
        return
    try:
        with ops_workflows._conn() as conn:
            _ensure_registered_users_table(conn)
            row = conn.execute("SELECT * FROM registered_users WHERE user_id=?", (user_id,)).fetchone()
            if row:
                USER_STORE[row["user_id"]] = {
                    "user_id": row["user_id"],
                    "display_name": row["display_name"],
                    "roles": ["citizen"],
                    "unit_id": None,
                    "organization_id": row["organization_id"],
                    "jurisdiction_id": row["jurisdiction_id"],
                    "facility_id": None,
                    "status": "active",
                    "is_demo": False,
                    "password_hash": row["password_hash"],
                }
    except Exception:
        pass


@app.post("/auth/register")
def register_citizen(payload: Dict[str, Any], request: Request):
    import re
    enforce_rate_limit(request, scope="auth_register", limit=15)
    user_id = str(payload.get("user_id") or "").strip().lower()
    password = str(payload.get("password") or "")
    display_name = str(payload.get("display_name") or user_id).strip()[:80] or user_id
    region = str(payload.get("region") or "north").strip().lower()
    if region not in {"north", "south", "lucknow"}:
        region = "north"
    if not re.fullmatch(r"[a-z0-9._-]{3,40}", user_id):
        raise HTTPException(422, "User ID must be 3-40 characters (letters, numbers, ., _, -)")
    if len(password) < 8 or len(password) > 128:
        raise HTTPException(422, "Password must be at least 8 characters")
    _load_registered_user(user_id)
    if user_id in USER_STORE:
        raise HTTPException(409, "User ID already exists")
    pw_hash = hash_password(password)
    now_iso = datetime.now(timezone.utc).isoformat()
    with ops_workflows._conn() as conn:
        _ensure_registered_users_table(conn)
        existing = conn.execute("SELECT 1 FROM registered_users WHERE user_id=?", (user_id,)).fetchone()
        if existing:
            raise HTTPException(409, "User ID already exists")
        conn.execute(
            "INSERT INTO registered_users (user_id, display_name, role, organization_id, jurisdiction_id, password_hash, created_at) VALUES (?,?,?,?,?,?,?)",
            (user_id, display_name, "citizen", "public", region, pw_hash, now_iso),
        )
        conn.commit()
    USER_STORE[user_id] = {
        "user_id": user_id,
        "display_name": display_name,
        "roles": ["citizen"],
        "unit_id": None,
        "organization_id": "public",
        "jurisdiction_id": region,
        "facility_id": None,
        "status": "active",
        "is_demo": False,
        "password_hash": pw_hash,
    }
    token, claims = create_access_token(
        user_id=user_id,
        role="citizen",
        roles=["citizen"],
        display_name=display_name,
        organization_id="public",
        jurisdiction_id=region,
        is_demo=False,
    )
    refresh_tok = create_refresh_token(user_id, "citizen")
    append_chained_audit(
        actor_id=user_id,
        actor_role="citizen",
        action="auth.register",
        target_type="user",
        target_id=user_id,
        data_mode=mode_manager.mode,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )
    return {
        "access_token": token,
        "refresh_token": refresh_tok,
        "token_type": "bearer",
        "user": {
            "sub": claims["sub"],
            "role": claims["role"],
            "roles": claims["roles"],
            "display_name": claims["display_name"],
            "organization_id": claims["organization_id"],
            "jurisdiction_id": claims["jurisdiction_id"],
            "facility_id": claims["facility_id"],
            "exp": claims["exp"],
        },
    }


@app.post("/auth/login")
def login_with_credentials(payload: Dict[str, Any], request: Request):
    enforce_rate_limit(request, scope="auth", limit=30)
    user_id = str(payload.get("user_id") or "").strip()
    _load_registered_user(user_id.lower())
    _load_registered_user(user_id)
    password = str(payload.get("password") or "")
    requested_role = payload.get("role")
    ip = request.client.host if request.client else None
    ua = request.headers.get("user-agent")
    try:
        auth_user = authenticate_user(
            user_id=user_id,
            password=password,
            requested_role=requested_role,
            live_mode=mode_manager.requires_live_only(),
        )
    except HTTPException as exc:
        append_chained_audit(
            actor_id=user_id or "anonymous",
            actor_role=normalize_role(requested_role),
            action="auth.login_failed",
            target_type="session",
            target_id=user_id,
            result="denied",
            data_mode=mode_manager.mode,
            ip_address=ip,
            user_agent=ua,
            details={"reason": exc.detail},
        )
        raise

    token, claims = create_access_token(
        user_id=auth_user["user_id"],
        role=auth_user["role"],
        roles=auth_user["roles"],
        display_name=auth_user["display_name"],
        unit_id=auth_user.get("unit_id"),
        organization_id=auth_user.get("organization_id"),
        jurisdiction_id=auth_user.get("jurisdiction_id"),
        facility_id=auth_user.get("facility_id"),
        is_demo=auth_user.get("is_demo", False),
    )
    refresh_tok = create_refresh_token(auth_user["user_id"], auth_user["role"])
    append_chained_audit(
        actor_id=auth_user["user_id"],
        actor_role=auth_user["role"],
        action="auth.login",
        target_type="session",
        target_id=auth_user["user_id"],
        data_mode=mode_manager.mode,
        ip_address=ip,
        user_agent=ua,
    )
    return {
        "success": True,
        "access_token": token,
        "refresh_token": refresh_tok,
        "token_type": "bearer",
        "user": {
            "user_id": claims["sub"],
            "role": claims["role"],
            "roles": claims["roles"],
            "display_name": claims["display_name"],
            "unit_id": claims.get("unit_id"),
            "is_demo": claims.get("is_demo", False),
            "permissions": claims["permissions"],
        },
    }


@app.post("/auth/refresh")
def refresh_auth_token(payload: Dict[str, Any]):
    rt = str(payload.get("refresh_token") or "")
    decoded = verify_refresh_token(rt)
    sub = str(decoded.get("sub") or "")
    _load_registered_user(sub.lower())
    _load_registered_user(sub)
    rec = USER_STORE.get(sub) or USER_STORE.get(sub.lower())
    if not rec or rec.get("status") != "active":
        raise HTTPException(status_code=401, detail="Account disabled or missing")
    if mode_manager.requires_live_only() and rec.get("is_demo", False):
        raise HTTPException(status_code=403, detail="Demo accounts are disabled in LIVE mode")
    role = decoded.get("role", rec["roles"][0])
    if role not in rec["roles"]:
        raise HTTPException(status_code=403, detail="Role removed")
    token, claims = create_access_token(
        user_id=rec["user_id"],
        role=role,
        roles=rec["roles"],
        display_name=rec["display_name"],
        unit_id=rec.get("unit_id"),
        organization_id=rec.get("organization_id"),
        jurisdiction_id=rec.get("jurisdiction_id"),
        facility_id=rec.get("facility_id"),
        is_demo=bool(rec.get("is_demo", False)),
    )
    return {"success": True, "access_token": token, "token_type": "bearer", "user": claims}


@app.post("/auth/switch-role")
def switch_assigned_role(
    payload: Dict[str, Any],
    request: Request,
    user: Dict[str, Any] = Depends(get_current_user),
):
    target_role = normalize_role(payload.get("role"))
    assigned = [normalize_role(r) for r in (user.get("roles") or [user.get("role", "citizen")])]
    if target_role not in assigned:
        append_chained_audit(
            actor_id=user["sub"],
            actor_role=user["role"],
            action="auth.role_switch_denied",
            target_type="role",
            target_id=target_role,
            result="denied",
            data_mode=mode_manager.mode,
            ip_address=request.client.host if request.client else None,
        )
        raise HTTPException(status_code=403, detail=f"Role '{target_role}' is not assigned to user '{user['sub']}'")

    prev_role = user["role"]
    token, claims = create_access_token(
        user_id=user["sub"],
        role=target_role,
        roles=assigned,
        display_name=user.get("display_name"),
        unit_id=user.get("unit_id"),
        organization_id=user.get("organization_id"),
        jurisdiction_id=user.get("jurisdiction_id"),
        facility_id=user.get("facility_id"),
        is_demo=bool(user.get("is_demo", False)),
    )
    refresh_tok = create_refresh_token(user["sub"], target_role)
    append_chained_audit(
        actor_id=user["sub"],
        actor_role=target_role,
        action="auth.role_switched",
        target_type="user",
        target_id=user["sub"],
        before_summary=prev_role,
        after_summary=target_role,
        data_mode=mode_manager.mode,
        ip_address=request.client.host if request.client else None,
    )
    return {"success": True, "access_token": token, "refresh_token": refresh_tok, "user": claims}


@app.get("/admin/users")
def list_users_admin(user: Dict[str, Any] = Depends(require_roles("admin"))):
    return {
        "success": True,
        "users": [
            {k: v for k, v in u.items() if k != "password_hash"}
            for u in USER_STORE.values()
        ],
    }


@app.post("/admin/users")
def create_user_admin(
    payload: Dict[str, Any],
    request: Request,
    user: Dict[str, Any] = Depends(require_roles("admin")),
):
    uid = str(payload.get("user_id") or "").strip()
    pw = str(payload.get("password") or "")
    roles = [normalize_role(r) for r in (payload.get("roles") or ["citizen"])]
    if not uid or len(pw) < 6:
        raise HTTPException(status_code=422, detail="Valid user_id and password (>=6 chars) required")
    USER_STORE[uid] = {
        "user_id": uid,
        "display_name": payload.get("display_name") or uid,
        "roles": roles,
        "unit_id": payload.get("unit_id"),
        "status": "active",
        "is_demo": bool(payload.get("is_demo", False)),
        "password_hash": hash_password(pw),
    }
    append_chained_audit(
        actor_id=user["sub"],
        actor_role=user["role"],
        action="admin.user_created",
        target_type="user",
        target_id=uid,
        after_summary=f"roles={roles}",
        data_mode=mode_manager.mode,
        ip_address=request.client.host if request.client else None,
    )
    return {"success": True, "user_id": uid, "roles": roles}


@app.post("/auth/token")
def issue_auth_token(req: AuthLoginRequest, request: Request):
    enforce_rate_limit(request, scope="auth", limit=30)
    canonical_role = normalize_role(req.role)
    if (mode_manager.environment == "production" or mode_manager.requires_live_only()):
        raise HTTPException(
            status_code=403,
            detail="Uncredentialed /auth/token role selection is disabled in production/LIVE mode. Use /auth/login.",
        )
    token, claims = create_access_token(
        user_id=req.user_id,
        role=canonical_role,
        roles=[canonical_role],
        display_name=req.display_name or req.user_id,
        unit_id=req.unit_id,
        is_demo=True,
    )
    write_audit_log(
        actor_id=req.user_id,
        actor_role=canonical_role,
        action="auth.token_issued",
        target_type="session",
        target_id=req.user_id,
        ip_address=request.client.host if request.client else None,
    )
    append_chained_audit(
        actor_id=req.user_id,
        actor_role=canonical_role,
        action="auth.token_issued",
        target_type="session",
        target_id=req.user_id,
        data_mode=mode_manager.mode,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )
    return {
        "success": True,
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "user_id": claims["sub"],
            "role": claims["role"],
            "roles": claims["roles"],
            "display_name": claims["display_name"],
            "unit_id": claims.get("unit_id"),
            "is_demo": True,
            "permissions": claims["permissions"],
        },
    }


@app.get("/auth/me")
def get_auth_me(user: Dict[str, Any] = Depends(get_current_user)):
    return {
        "success": True,
        "user": user,
        "available_roles": list(ROLES),
    }


@app.post("/auth/logout")
def logout_session(
    payload: Optional[Dict[str, Any]] = None,
    user: Dict[str, Any] = Depends(get_current_user),
):
    from raksh_path.core.security import revoke_token_jti, verify_refresh_token
    revoke_token_jti(user.get("jti"), expires_at=user.get("exp"))
    rt = (payload or {}).get("refresh_token") if isinstance(payload, dict) else None
    if rt:
        try:
            decoded = verify_refresh_token(str(rt))
            if decoded.get("sub") == user.get("sub"):
                revoke_token_jti(decoded.get("jti"), expires_at=decoded.get("exp"))
        except HTTPException:
            pass
    return {"success": True, "message": "Session revoked."}


@app.get("/api/v1/mountain/trails")
def get_mountain_trails():
    from raksh_path.core.domain_modules import MOUNTAIN_CORRIDORS, ESTABLISHED_TREKKING_TRAILS
    return {"corridors": MOUNTAIN_CORRIDORS, "trails": ESTABLISHED_TREKKING_TRAILS}


@app.post("/api/v1/mountain/checkin")
def post_mountain_checkin(payload: Dict[str, Any]):
    from raksh_path.core.domain_modules import record_trek_checkin
    return {"success": True, "checkin": record_trek_checkin(payload)}


@app.get("/api/v1/coastal/evacuation")
def get_coastal_evacuation(region_id: Optional[str] = None):
    from raksh_path.core.domain_modules import COASTAL_ZONES, get_coastal_evacuation_guidance
    reg_id = region_id or DEFAULT_REGION_ID
    shelters = emergency_services.list_shelters(region_id=reg_id)
    return {
        "coastal_zones": COASTAL_ZONES,
        "guidance": get_coastal_evacuation_guidance(reg_id, shelters),
    }


@app.get("/api/v1/transport/dashboard")
def get_gov_transport_dashboard(
    region_id: Optional[str] = None,
    user: Dict[str, Any] = Depends(require_roles("transport_officer", "depot_manager", "district_officer", "commander", "gov_admin", "admin")),
):
    from raksh_path.core.domain_modules import get_transport_dashboard
    from raksh_path.core.security import require_jurisdiction_access
    if region_id:
        require_jurisdiction_access(user, region_id)
    if not mode_manager.synthetic_scenarios_active:
        raise HTTPException(status_code=503, detail="Live transport feed unavailable")
    return get_transport_dashboard(region_id)


@app.post("/api/v1/transport/disruptions/{disruption_id}/confirm")
def confirm_gov_transport_disruption(
    disruption_id: str,
    payload: Dict[str, Any],
    user: Dict[str, Any] = Depends(require_roles("transport_officer", "depot_manager", "district_officer", "commander", "gov_admin", "admin")),
):
    from raksh_path.core.domain_modules import confirm_transport_disruption
    action = payload.get("action", "confirm_diversion")
    try:
        updated = confirm_transport_disruption(disruption_id, action, user["sub"], payload.get("diversion_note"))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if not updated:
        raise HTTPException(status_code=404, detail="Disruption not found")
    return {"success": True, "disruption": updated}


@app.get("/ops/status")
def get_operational_status(user: Optional[Dict[str, Any]] = Depends(get_optional_user)):
    is_admin = bool(user and user.get("role") == "admin")
    sensors = iot_registry.list_sensors()
    adapters = adapter_registry.list_health()
    last_syncs = [a["last_sync_at"] for a in adapters if a.get("last_sync_at")]
    return {
        "success": True,
        "api_status": "healthy",
        "version": "3.0.0",
        "environment": APP_ENV,
        "build_sha": BUILD_SHA,
        "operating_mode": mode_manager.get_state(),
        "model": {
            "version": "flood_lightgbm_v2.1",
            "loaded": flood_model.classifier is not None,
            "metrics": flood_model.metrics,
        },
        "websocket": ws_manager.get_status(),
        "external_adapters": adapters,
        "sensors_summary": {
            "total": len(sensors),
            "online": sum(1 for s in sensors if s.get("computed_status") == "online"),
            "delayed": sum(1 for s in sensors if s.get("computed_status") == "delayed"),
            "offline": sum(1 for s in sensors if s.get("computed_status") == "offline"),
        },
        "last_successful_sync": max(last_syncs) if last_syncs else None,
        "background_worker": _WORKER_STATUS,
        "integrations": _mask_integrations(emergency_services.get_integration_adapters_status(), is_admin),
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/audit/logs")
def fetch_audit_logs(
    limit: int = Query(100, ge=1, le=500),
    actor_id: Optional[str] = Query(None),
    action: Optional[str] = Query(None),
    user: Dict[str, Any] = Depends(require_roles("dispatcher", "commander", "admin")),
):
    chained = get_chained_audit_logs(limit=limit, actor_id=actor_id, action=action)
    db_logs = get_audit_logs(limit=limit) if not actor_id and not action else []
    merged = chained if chained else db_logs
    return {"success": True, "count": len(merged), "logs": merged}


@app.get("/audit/verify")
def verify_audit_integrity(user: Dict[str, Any] = Depends(require_roles("dispatcher", "commander", "admin"))):
    return {"success": True, **verify_audit_chain()}


@app.get("/audit/export")
def export_audit_csv(user: Dict[str, Any] = Depends(require_roles("admin"))):
    import io, csv
    from fastapi.responses import StreamingResponse
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["id", "timestamp_utc", "actor_id", "actor_role", "action", "target_type", "target_id", "result", "data_mode", "entry_hash"])
    for row in get_chained_audit_logs(limit=500):
        writer.writerow([row.get("id"), row.get("timestamp_utc"), row.get("actor_id"), row.get("actor_role"), row.get("action"), row.get("target_type"), row.get("target_id"), row.get("result"), row.get("data_mode"), row.get("entry_hash")])
    buf.seek(0)
    return StreamingResponse(buf, media_type="text/csv", headers={"Content-Disposition": "attachment; filename=rakshapath_audit.csv"})


# ----------------- OPERATING MODE (MODULE 12) -----------------

@app.get("/mode")
def get_operating_mode():
    return {"success": True, **mode_manager.get_state()}


@app.get("/mode/preflight")
def get_live_preflight(user: Dict[str, Any] = Depends(require_roles("commander", "admin"))):
    return {"success": True, **_compute_live_preflight()}


@app.post("/mode")
async def switch_operating_mode(
    req: Dict[str, Any],
    region_id: str = Query("prayagraj"),
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    if user and user.get("role") not in ("commander", "admin", "dispatcher"):
        raise HTTPException(status_code=403, detail="Insufficient privileges to switch operating mode")
    target_mode = str(req.get("mode") or "")
    reason = str(req.get("reason") or "")
    enforce_preflight = bool(req.get("enforce_preflight", False))
    confirm_phrase = str(req.get("confirm_phrase") or "")
    preflight = _compute_live_preflight()

    if target_mode == "live" and enforce_preflight and not preflight["ready"] and confirm_phrase != "ENABLE LIVE":
        raise HTTPException(
            status_code=400,
            detail={"message": "LIVE mode preflight failed; type 'ENABLE LIVE' to override.", "gaps": preflight["gaps"]},
        )

    actor = user["sub"] if user else "command_operator"
    actor_role = user["role"] if user else "commander"
    try:
        state = mode_manager.set_mode(target_mode, actor=actor, reason=reason)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    synced_sources = None
    if target_mode in ("live", "hybrid"):
        reg = region_manager.get_region(region_id)
        center = reg.get("center", {"lat": 25.4358, "lon": 81.8463})
        try:
            om_w = await adapter_registry.adapters["open_meteo_weather"].fetch(region_id, center["lat"], center["lon"])
            om_f = await adapter_registry.adapters["open_meteo_flood"].fetch(region_id, center["lat"], center["lon"])
            synced_sources = [om_w.to_dict(), om_f.to_dict()]
        except Exception:
            synced_sources = None

    write_audit_log(actor_id=actor, actor_role=actor_role, action="mode.changed", details={"mode": target_mode, "reason": reason})
    append_chained_audit(
        actor_id=actor,
        actor_role=actor_role,
        action="mode.changed",
        target_type="operating_mode",
        target_id=target_mode,
        after_summary=f"mode={target_mode}",
        data_mode=target_mode,
        details={"reason": reason, "preflight_ready": preflight["ready"]},
    )
    ws_manager.broadcast_sync(event_type="mode.changed", payload=state)
    return {"success": True, **state, "preflight": preflight, "live_sync": synced_sources}


@app.get("/mode/comparison")
def compare_simulation_vs_live():
    from raksh_path.simulation.sim_engine import load_or_run_simulation
    sim = load_or_run_simulation()
    all_inc = get_all_incidents()
    live_inc = [i for i in all_inc if i.get("data_origin") == "live"]
    sim_inc = [i for i in all_inc if i.get("data_origin") != "live"]
    active_etas = [
        float(m["primary_route"].get("eta_minutes"))
        for m in updater.active_missions.values()
        if m.get("primary_route", {}).get("eta_minutes") is not None
    ]
    return {
        "success": True,
        "operating_mode": mode_manager.mode,
        "simulated_benchmark": sim.get("metrics", {}),
        "live_vs_simulation_counts": {
            "live_incidents_total": len(live_inc),
            "live_incidents_resolved": sum(1 for i in live_inc if i.get("status") == "resolved"),
            "simulation_incidents_total": len(sim_inc),
            "observed_avg_mission_eta_min": round(sum(active_etas) / len(active_etas), 1) if active_etas else None,
        },
    }


# ----------------- WEBSOCKETS (MODULE 2) -----------------

@app.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: Optional[str] = Query(default=None),
    region_id: Optional[str] = Query(default=None),
):
    if mode_manager.environment == "staging":
        return await staging.socket(websocket, region_id, CORS_ORIGINS)
    try:
        conn = await ws_manager.connect(websocket, token=token, region_id=region_id)
    except HTTPException:
        await websocket.close(code=1008)
        return

    try:
        while True:
            raw = await websocket.receive_json()
            msg_type = raw.get("type")
            if msg_type == "ping":
                pong = ws_manager.record_heartbeat(conn.connection_id)
                if pong:
                    await websocket.send_json(pong)
            elif msg_type == "subscribe_region":
                conn.region_id = raw.get("region_id")
    except WebSocketDisconnect:
        ws_manager.disconnect(conn.connection_id)
    except Exception:
        ws_manager.disconnect(conn.connection_id)


# ----------------- REGIONS, FLEET & MULTI-DISASTER -----------------

@app.get("/regions")
def get_regions():
    return {"success": True, "regions": region_manager.list_regions()}


@app.get("/regions/national-overview")
def get_national_overview():
    regions = region_manager.list_regions()
    overview = []
    basin_info = {
        "prayagraj": {"basin": "Ganga & Yamuna Confluence", "alert_level": "Severe Flood Warning", "river_level": "85.20m (Danger 85.73m)", "surge_trend": "+1.2m Rising", "vulnerability": "High (Lowland Sangam & Daraganj)"},
        "patna": {"basin": "Middle Ganga Basin", "alert_level": "Flood Alert Watch", "river_level": "49.80m (Danger 50.52m)", "surge_trend": "+0.8m Moderate", "vulnerability": "Moderate (Ganga Embankments)"},
        "guwahati": {"basin": "Brahmaputra Valley", "alert_level": "Critical River Breach", "river_level": "49.50m (Danger 49.68m)", "surge_trend": "+1.9m Rapid Surge", "vulnerability": "Critical (Riverbank Submergence)"},
        "mumbai": {"basin": "Konkan Coastal & Mithi Basin", "alert_level": "High Tide & Urban Surge", "river_level": "4.80m (Danger 5.50m)", "surge_trend": "+0.5m High Tide", "vulnerability": "Urban Lowlands & Underpasses"},
        "delhi": {"basin": "Upper Yamuna Floodplain", "alert_level": "Yamuna Surge Warning", "river_level": "205.10m (Danger 205.33m)", "surge_trend": "+1.1m High", "vulnerability": "Floodplain Monasteries & Ring Road"},
        "chennai": {"basin": "Coromandel Coastal (Adyar & Cooum)", "alert_level": "Northeast Monsoon Watch", "river_level": "5.40m (Danger 7.50m)", "surge_trend": "+0.4m Surface Runoff", "vulnerability": "Urban Drainage & Marshlands"},
        "kolkata": {"basin": "Lower Gangetic Delta & Hooghly", "alert_level": "Tidal Inundation Alert", "river_level": "6.20m (Danger 7.80m)", "surge_trend": "+0.6m Tidal Surge", "vulnerability": "Strand Road & Lowland Wards"},
    }
    for r in regions:
        rid = r["id"]
        info = basin_info.get(rid, {
            "basin": f"{r['name']} Basin",
            "alert_level": "Active Flood Monitoring",
            "river_level": "Approaching Warning Level",
            "surge_trend": "+0.5m",
            "vulnerability": "Floodplain Lowlands",
        })
        overview.append({
            "id": rid,
            "name": r.get("name", rid),
            "state": r.get("state", "India"),
            "center_lat": r.get("center_lat", r.get("center", {}).get("lat", 25.4358)),
            "center_lon": r.get("center_lon", r.get("center", {}).get("lon", 81.8463)),
            "pilot_ready": r.get("pilot_ready", False),
            **info,
        })
    return {
        "success": True,
        "national_status": "MONSOON DISASTER READINESS ACTIVE",
        "regions_count": len(overview),
        "overview": overview,
    }


@app.get("/national/dashboard")
def get_national_flood_dashboard():
    return {"success": True, **build_national_dashboard()}


@app.get("/national/basins/{basin_id}")
def get_national_basin_detail(basin_id: str):
    basin = get_basin_drilldown(basin_id)
    if not basin:
        raise HTTPException(status_code=404, detail=f"Basin '{basin_id}' not found")
    return {"success": True, "basin": basin}


@app.get("/vehicles")
def list_vehicle_profiles():
    """Single source of truth for vehicle profiles from backend/config/vehicle_profiles.yaml."""
    return {"success": True, "profiles": vehicle_manager.list_profiles()}


@app.get("/fleet")
def get_fleet(region_id: str = Query("prayagraj")):
    return {"success": True, "fleet": live_tracker.get_enriched_fleet(region_id)}


@app.get("/hospitals")
def get_hospitals(
    region_id: str = Query("prayagraj"),
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    is_admin = bool(user and user.get("role") == "admin")
    return {
        "success": True,
        "hospitals": emergency_services.get_hospitals_directory(region_id),
        "integrations": _mask_integrations(emergency_services.get_integration_adapters_status(), is_admin),
    }


@app.get("/shelters")
def get_region_shelters(region_id: Optional[str] = Query(None)):
    return {"success": True, "shelters": emergency_services.list_shelters(region_id=region_id)}


@app.patch("/shelters/{shelter_id}")
def update_region_shelter(
    shelter_id: str,
    req: ShelterUpdateRequest,
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    if user and user.get("role") not in ("dispatcher", "commander", "admin"):
        raise HTTPException(status_code=403, detail="Dispatcher/Commander role required to update shelters")
    actor = user["sub"] if user else "dispatcher_console"
    role = user["role"] if user else "dispatcher"
    try:
        updated = emergency_services.update_shelter_capacity(
            shelter_id=shelter_id,
            capacity_used=req.capacity_used,
            status=req.status,
            actor_id=actor,
            actor_role=role,
        )
        return {"success": True, "shelter": updated}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.get("/integrations/status")
def get_integrations_status():
    return {"success": True, "adapters": emergency_services.get_integration_adapters_status()}


@app.get("/api/v1/sources/health")
def get_v1_sources_health():
    from raksh_path.core.hazard_schema import get_freshness_limit_sec
    sources = adapter_registry.list_health()
    for s in sources:
        s["freshness_limit_sec"] = get_freshness_limit_sec(s.get("source_id"), s.get("category"))
    return {
        "environment": mode_manager.environment,
        "operating_mode": mode_manager.mode,
        "sources": sources,
    }


@app.get("/disasters")
def get_disasters():
    return {"success": True, "disasters": hazard_registry.list_catalog()}


@app.get("/api/v1/travel-modes")
def list_v1_travel_modes(
    region_id: Optional[str] = None,
    selected_mode: str = "auto",
    origin_lat: Optional[float] = None,
    origin_lon: Optional[float] = None,
    dest_lat: Optional[float] = None,
    dest_lon: Optional[float] = None,
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    from raksh_path.core.travel_modes import TRAVEL_MODES, detect_travel_context
    role = user.get("role", "citizen") if user else "citizen"
    ctx = detect_travel_context(
        selected_mode=selected_mode,
        region_id=region_id,
        origin_lat=origin_lat,
        origin_lon=origin_lon,
        dest_lat=dest_lat,
        dest_lon=dest_lon,
        user_role=role,
    )
    visible_modes = [
        m for m in TRAVEL_MODES
        if not m.get("restricted_roles") or role in m["restricted_roles"]
    ]
    return {"modes": visible_modes, "context": ctx}


@app.get("/api/v1/map/risk-overlay")
def get_v1_risk_overlay(region_id: Optional[str] = None):
    from raksh_path.core.risk_classifier import build_risk_overlay
    reg_id = region_id or DEFAULT_REGION_ID
    raw_incidents = [i for i in get_all_incidents() if i.get("region_id") == reg_id]
    filtered = mode_manager.filter_records_for_mode(raw_incidents, include_synthetic_in_hybrid=True)
    omw = adapter_registry.adapters.get("open_meteo_weather")
    has_weather = bool(omw and omw.last_result and omw.last_result.is_live_verified)
    overlay = build_risk_overlay(
        filtered,
        has_recent_weather=has_weather,
        allow_synthetic=mode_manager.allows_synthetic(),
    )
    overlay["region_id"] = reg_id
    overlay["operating_mode"] = mode_manager.mode
    return overlay


# ----------------- LIVE DATA SOURCES & IOT SENSORS (MODULE 1) -----------------

@app.get("/sensors")
def list_sensors(region_id: Optional[str] = Query(None)):
    return {
        "success": True,
        "sensors": iot_registry.list_sensors(region_id=region_id),
        "external_sources": adapter_registry.list_health(),
    }


@app.post("/sensors/sync")
async def sync_external_sources(region_id: str = Query("prayagraj")):
    reg = region_manager.get_region(region_id)
    center = reg.get("center", {"lat": 25.4358, "lon": 81.8463})
    results = await adapter_registry.sync_region(region_id, center["lat"], center["lon"])
    return {
        "success": True,
        "region_id": region_id,
        "synced_at": datetime.now(timezone.utc).isoformat(),
        "sources": results,
    }


@app.post("/sensors/{sensor_id}/ingest")
def ingest_iot_sensor(
    sensor_id: str,
    req: SensorIngestRequest,
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    if user and user.get("role") not in ("commander", "admin"):
        raise HTTPException(status_code=403, detail="Only commander or admin can ingest sensor telemetry")
    meta = req.metadata or {}
    is_test_packet = meta.get("source") == "ops_test_ingest" or bool(meta.get("is_synthetic", False)) or req.quality_flag == "test"
    if is_test_packet and mode_manager.mode != "simulation":
        raise HTTPException(
            status_code=403,
            detail="Synthetic telemetry ingestion is allowed only in SIMULATION mode (blocked in HYBRID/LIVE).",
        )
    if req.rainfall_mm_h is not None and (req.rainfall_mm_h < 0.0 or req.rainfall_mm_h > 300.0):
        raise HTTPException(status_code=422, detail="rainfall_mm_h must be between 0 and 300 mm/h")
    if req.water_level_m is not None and (req.water_level_m < -10.0 or req.water_level_m > 500.0):
        raise HTTPException(status_code=422, detail="water_level_m out of valid range (-10 to 500 m)")
    if req.water_depth_cm is not None and (req.water_depth_cm < 0.0 or req.water_depth_cm > 1500.0):
        raise HTTPException(status_code=422, detail="water_depth_cm out of valid range (0 to 1500 cm)")
    try:
        res = iot_registry.ingest_observation(
            sensor_id=sensor_id,
            water_level_m=req.water_level_m,
            water_depth_cm=req.water_depth_cm,
            discharge_cumecs=req.discharge_cumecs,
            rainfall_mm_h=req.rainfall_mm_h,
            source_timestamp=req.source_timestamp,
            quality_flag=req.quality_flag,
            gateway_id=req.gateway_id,
            metadata=meta,
            is_synthetic=is_test_packet,
        )
        append_chained_audit(
            actor_id=user["sub"] if user else "sensor_api",
            actor_role=user["role"] if user else "system",
            action="telemetry.ingested",
            target_type="sensor",
            target_id=sensor_id,
            after_summary=f"level={req.water_level_m}m rain={req.rainfall_mm_h}mm/h synth={is_test_packet}",
            data_mode=mode_manager.mode,
        )
        return {"success": True, **res}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.get("/sensors/observations")
def list_sensor_observations(
    sensor_id: Optional[str] = Query(None),
    region_id: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
):
    obs = get_sensor_observations(
        sensor_id=sensor_id,
        region_id=region_id,
        include_synthetic=mode_manager.allows_synthetic(),
        limit=limit,
    )
    return {"success": True, "mode": mode_manager.mode, "observations": obs}


@app.get("/weather/live")
async def get_live_weather_and_river(region_id: str = Query("prayagraj")):
    """
    Fetches live Open-Meteo weather & GloFAS river discharge for the region
    and reports honest connection/freshness metadata for all official feeds.
    """
    reg = region_manager.get_region(region_id)
    center = reg.get("center", {"lat": 25.4358, "lon": 81.8463})
    om_weather = await adapter_registry.adapters["open_meteo_weather"].fetch(region_id, center["lat"], center["lon"])
    om_flood = await adapter_registry.adapters["open_meteo_flood"].fetch(region_id, center["lat"], center["lon"])
    return {
        "success": True,
        "region_id": region_id,
        "region_name": reg.get("name", region_id),
        "synced_at": datetime.now(timezone.utc).isoformat(),
        "weather": om_weather.to_dict(),
        "river_discharge": om_flood.to_dict(),
        "all_sources": adapter_registry.list_health(),
    }


@app.post("/routes")
@app.post("/api/route")
def compute_backend_route(payload: Dict[str, Any], user: Optional[Dict[str, Any]] = Depends(get_optional_user)):
    """
    Computes flood-safe emergency corridor vs naive shortest route on the backend road graph.
    Accepts either lat/lon coordinates or region node coordinates.
    """
    region_id = payload.get("region_id", "prayagraj")
    if router.region_id != region_id:
        router.switch_region(region_id)

    origin_lat = payload.get("origin_lat")
    origin_lon = payload.get("origin_lon")
    dest_lat = payload.get("dest_lat")
    dest_lon = payload.get("dest_lon")

    G = router.G
    nodes_list = list(G.nodes(data=True))
    if (origin_lat is None or origin_lon is None) and nodes_list:
        origin_lat = nodes_list[0][1]["y"]
        origin_lon = nodes_list[0][1]["x"]
    if (dest_lat is None or dest_lon is None) and nodes_list:
        dest_lat = nodes_list[-1][1]["y"]
        dest_lon = nodes_list[-1][1]["x"]

    vehicle = payload.get("vehicle_type", "ambulance")
    dest_type = str(payload.get("dest_type") or "").lower()
    if vehicle == "ambulance" and dest_type and dest_type not in ("incident", "hospital", "shelter"):
        raise HTTPException(
            status_code=422,
            detail=f"Invalid destination type '{dest_type}' for ambulance dispatch. Allowed: incident, hospital, shelter.",
        )
    from raksh_path.core.travel_modes import detect_travel_context
    context = detect_travel_context(
        str(payload.get("travel_mode") or "auto"), region_id, origin_lat, origin_lon,
        dest_lat, dest_lon, (user or {}).get("role", "citizen"),
    )
    disaster_type = payload.get("disaster_type")
    if disaster_type in (None, "auto", "not_sure"):
        disaster_type = {"mountain": "landslide", "coastal": "cyclone"}.get(context["selected_mode"], "flood")
    res = router.compute_dual_routes(
        origin_lat=float(origin_lat),
        origin_lon=float(origin_lon),
        dest_lat=float(dest_lat),
        dest_lon=float(dest_lon),
        vehicle_class=vehicle,
        start_hour=updater.current_hour,
        scenario_id=updater.active_scenario_id,
        severity=int(payload.get("severity", 3)),
        disaster_type=disaster_type,
    )
    if not res.get("success"):
        raise HTTPException(
            status_code=400,
            detail={
                "message": res.get("message", "No route found"),
                "both_routes_closed": bool(res.get("both_routes_closed", True)),
            },
        )
    prim = res["primary_route"]
    has_distinct = bool(res.get("has_distinct_backup", False))
    bak = res.get("backup_route") if has_distinct else None
    graph_source = res.get("graph_source", "city_road_network")
    is_road_verified = graph_source == "city_road_network"
    prim_passable = prim["overall_reliability_pct"] >= 50 and prim.get("min_segment_passability", 1.0) >= 0.45
    if not prim_passable:
        prim_grade = "ROUTE BLOCKED"
    elif prim["overall_reliability_pct"] >= 85:
        prim_grade = "GRADE A - OPTIMAL"
    else:
        prim_grade = "GRADE B - CAUTION"

    bak_passable = bool(bak and bak["overall_reliability_pct"] >= 50 and bak.get("min_segment_passability", 1.0) >= 0.45)

    return {
        "success": True,
        "both_routes_closed": False,
        "source": "fastapi_backend_router",
        "graph_source": graph_source,
        "travel_context": context,
        "is_road_verified": is_road_verified,
        "has_distinct_backup": bool(res.get("has_distinct_backup", False)),
        "shared_crossings": res.get("shared_crossings", []),
        "shares_critical_crossing": bool(res.get("shares_critical_crossing", False)),
        "data_quality": "verified_road_graph" if is_road_verified else "estimated_shifted_graph",
        "safe_corridor": {
            "coordinates": prim["coordinates"],
            "total_distance_km": prim["total_distance_km"],
            "estimated_transit_time_min": prim["total_duration_minutes"],
            "average_risk_multiplier": round(100.0 / max(10.0, prim["overall_reliability_pct"]), 2),
            "safety_grade": prim_grade,
            "is_fully_passable": prim_passable,
            "status_reason": prim.get("status_reason", "Evaluated on city road network"),
            "segments": prim.get("segments", []),
        },
        "shortest_naive": {
            "coordinates": bak["coordinates"],
            "total_distance_km": bak["total_distance_km"],
            "estimated_transit_time_min": bak["total_duration_minutes"],
            "average_risk_multiplier": round(100.0 / max(10.0, bak["overall_reliability_pct"]), 2),
            "is_fully_passable": bak_passable,
            "status_reason": bak.get("status_reason", "Alternative corridor"),
        } if bak else None,
        "comparison": {
            "distance_diff_km": round(max(0.0, prim["total_distance_km"] - bak["total_distance_km"]), 2) if bak else 0.0,
            "risk_reduction_pct": round(max(0.0, prim["overall_reliability_pct"] - bak["overall_reliability_pct"]), 1) if bak else 0.0,
            "hazards_avoided_count": len(updater.blocked_reports),
        },
    }


@app.post("/api/hazard/suggest")
async def suggest_hazard_endpoint(payload: Dict[str, Any]):
    """Suggests most likely hazard using GPS, live Open-Meteo weather/river, and recent verified reports (~5km, 6h)."""
    from datetime import datetime, timedelta, timezone
    from raksh_path.core.disaster_types import suggest_hazard_from_signals
    from raksh_path.core.road_graph import haversine_distance_m

    region_id = payload.get("region_id") or "prayagraj"
    reg = region_manager.get_region(region_id)
    lat = float(payload.get("lat") if payload.get("lat") is not None else reg.get("center", {}).get("lat", 25.4358))
    lon = float(payload.get("lon") if payload.get("lon") is not None else reg.get("center", {}).get("lon", 81.8463))
    device_shaking_confirmed = bool(payload.get("device_shaking_confirmed", False))

    weather_res = await adapter_registry.adapters["open_meteo_weather"].fetch(region_id, lat, lon)
    flood_res = await adapter_registry.adapters["open_meteo_flood"].fetch(region_id, lat, lon)
    w_obs_list = getattr(weather_res, "observations", None) or (weather_res.get("observations") if isinstance(weather_res, dict) else [])
    r_obs_list = getattr(flood_res, "observations", None) or (flood_res.get("observations") if isinstance(flood_res, dict) else [])
    weather_obs = w_obs_list[0] if w_obs_list else None
    river_obs = r_obs_list[0] if r_obs_list else None

    cutoff = datetime.now(timezone.utc) - timedelta(hours=6)
    all_verified = list_reports(region_id=region_id, status_filter="verified")
    nearby_verified = []
    for rep in all_verified:
        try:
            d_m = haversine_distance_m(lat, lon, float(rep["lat"]), float(rep["lon"]))
            if d_m <= 5500.0:
                created_raw = rep.get("created_at")
                if created_raw:
                    dt = datetime.fromisoformat(str(created_raw).replace("Z", "+00:00"))
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=timezone.utc)
                    if dt < cutoff:
                        continue
                nearby_verified.append(rep)
        except Exception:
            continue

    result = suggest_hazard_from_signals(
        lat=lat,
        lon=lon,
        region_data=reg,
        weather_obs=weather_obs,
        river_obs=river_obs,
        nearby_verified_reports=nearby_verified,
        device_shaking_confirmed=device_shaking_confirmed,
    )
    return {"success": True, **result}


# ----------------- CREW GPS TRACKING (MODULE 3) -----------------

@app.post("/telemetry/gps")
def post_crew_gps(
    req: CrewGPSUpdateRequest,
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    if user and user.get("role") == "citizen":
        raise HTTPException(status_code=403, detail="Citizens cannot publish rescue unit telemetry")
    try:
        return live_tracker.update_gps(
            unit_id=req.unit_id,
            region_id=req.region_id,
            lat=req.lat,
            lon=req.lon,
            speed_kph=req.speed_kph or 0.0,
            heading=req.heading or 0.0,
            accuracy_m=req.accuracy_m,
            battery_pct=req.battery_pct,
            connectivity=req.connectivity or "4G",
            crew_status=req.crew_status or "available",
            assigned_incident_id=req.assigned_incident_id,
            traffic_factor=req.traffic_factor or 1.0,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.get("/telemetry/gps/{unit_id}/history")
def get_unit_gps_history(unit_id: str, limit: int = Query(50, ge=1, le=200)):
    return {"success": True, "unit_id": unit_id, "history": live_tracker.get_history(unit_id, limit=limit)}


@app.get("/telemetry/route-alerts")
def get_pending_route_confirmations():
    return {"success": True, "pending_confirmations": live_tracker.get_pending_confirmations()}


@app.post("/telemetry/route-confirm")
def confirm_crew_route_change(
    req: RouteChangeConfirmationRequest,
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    if user and user.get("role") == "citizen":
        raise HTTPException(status_code=403, detail="Citizens cannot confirm rescue route changes")
    actor = user["sub"] if user else req.unit_id
    try:
        return live_tracker.confirm_route_change(
            unit_id=req.unit_id,
            mission_id=req.mission_id,
            confirmed=req.confirmed,
            actor=actor,
            notes=req.notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


# ----------------- MAP & ROAD SEGMENTS -----------------

@app.get("/segments")
def get_segments(
    vehicle: str = Query("ambulance"),
    hour: float = Query(0.0, ge=0.0, le=6.0),
    scenario: Optional[str] = Query(None),
    region_id: str = Query("prayagraj"),
    disaster_type: str = Query("flood"),
):
    if router.region_id != region_id:
        router.switch_region(region_id)
    scen_id = scenario or updater.active_scenario_id
    rain_1h, accum_3h, surge_m = get_scenario_conditions_at_time(scen_id, hour)

    G = router.G
    features = []
    scen_intensity = SCENARIOS_CONFIG.get("scenarios", {}).get(scen_id, {}).get("intensity", 1.2)

    for u, v, k, attrs in G.edges(keys=True, data=True):
        if disaster_type != "flood":
            pass_prob, status, color, reason = evaluate_multi_hazard_edge(
                edge_attrs=attrs,
                disaster_type=disaster_type,
                vehicle_class=vehicle,
                scenario_intensity=scen_intensity,
            )
            depth_m = 0.0
        else:
            depth_m, _ = flood_model.predict_edge_flood(
                edge_attrs=attrs,
                rainfall_1h_mm=rain_1h,
                rainfall_3h_accum_mm=accum_3h,
                river_surge_m=surge_m,
            )
            if attrs.get("observed_water_depth_m") is not None:
                depth_m = max(depth_m, float(attrs["observed_water_depth_m"]))

            pass_prob, reason = vehicle_manager.calculate_passability_probability(
                vehicle_class=vehicle,
                water_depth_m=depth_m,
                edge_attrs=attrs,
            )
            if pass_prob >= 0.80:
                status, color = "safe", "#10B981"
            elif pass_prob >= 0.40:
                status, color = "caution", "#F59E0B"
            else:
                status, color = "impassable", "#EF4444"

        geom = attrs.get("geometry")
        if not geom:
            u_node = G.nodes[u]
            v_node = G.nodes[v]
            geom = [[u_node["x"], u_node["y"]], [v_node["x"], v_node["y"]]]

        features.append({
            "type": "Feature",
            "geometry": {"type": "LineString", "coordinates": geom},
            "properties": {
                "edge_id": attrs.get("edge_id"),
                "u": u,
                "v": v,
                "name": attrs.get("name", "Road"),
                "length_m": attrs.get("length", 0.0),
                "speed_kph": attrs.get("speed_kph", 30.0),
                "elevation_m": attrs.get("elevation_m", 80.0),
                "hand_m": attrs.get("hand_m", 5.0),
                "is_bridge": bool(attrs.get("is_bridge", False)),
                "water_depth_m": depth_m,
                "water_depth_cm": round(depth_m * 100.0, 1),
                "pass_probability": pass_prob,
                "pass_probability_pct": round(pass_prob * 100.0, 1),
                "status": status,
                "color": color,
                "is_blocked_by_report": bool(attrs.get("is_blocked_by_report", False)),
                "constraint_violation": reason,
            },
        })

    return {
        "type": "FeatureCollection",
        "metadata": {
            "vehicle": vehicle,
            "hour": hour,
            "scenario": scen_id,
            "disaster_type": disaster_type,
            "operating_mode": mode_manager.mode,
            "rainfall_1h_mm": rain_1h,
            "river_surge_m": surge_m,
            "total_segments": len(features),
        },
        "features": features,
    }


@app.get("/nodes")
def get_nodes():
    features = graph_nodes_to_geojson_features(router.G)
    return {"type": "FeatureCollection", "features": features}


# ----------------- PREDICTIVE ROUTE FAILURE ALERTS (MODULE 8) -----------------

@app.get("/predictions/route-alerts")
def get_predictive_route_alerts(
    region_id: str = Query("prayagraj"),
    vehicle: str = Query("ambulance"),
    hour: Optional[float] = Query(None),
    scenario: Optional[str] = Query(None),
):
    return {
        "success": True,
        **evaluate_predictive_route_alerts(
            region_id=region_id,
            vehicle_class=vehicle,
            scenario_id=scenario or updater.active_scenario_id,
            current_hour=updater.current_hour if hour is None else hour,
        ),
    }


# ----------------- INCIDENTS, COLLABORATIVE COMMAND & DISPATCH -----------------

@app.post("/incidents")
def create_incident(
    inc: IncidentCreate,
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    inc_id = f"INC-{uuid.uuid4().hex[:6].upper()}"
    is_synth = inc.is_synthetic if inc.is_synthetic is not None else (mode_manager.mode == "simulation")
    origin = "simulation" if is_synth else "live"

    incident_data = {
        "id": inc_id,
        "region_id": inc.region_id or "prayagraj",
        "lat": inc.lat,
        "lon": inc.lon,
        "incident_type": inc.incident_type,
        "disaster_type": inc.disaster_type,
        "severity": inc.severity,
        "required_specialty": inc.required_specialty,
        "description": inc.description,
        "status": "pending",
        "data_origin": origin,
    }
    save_incident(incident_data)

    actor_id = user["sub"] if user else "api_operator"
    actor_role = user["role"] if user else "dispatcher"

    rec = dispatch_engine.recommend_for_incident(
        incident=incident_data,
        scenario_id=updater.active_scenario_id,
        start_hour=updater.current_hour,
    )

    if rec.get("success"):
        updater.register_mission(incident_data, rec)
        record_assignment_history(
            incident_id=inc_id,
            unit_id=rec["recommended_unit"]["unit_id"],
            hospital_id=rec["recommended_hospital"]["id"],
            assigned_by=actor_id,
            action="initial_dispatch",
            eta_minutes=rec["total_eta_minutes"],
            reliability_pct=rec["combined_reliability_pct"],
            reason=rec["explanation"],
        )

    add_activity_event(
        event_type="incident_created",
        actor_id=actor_id,
        actor_role=actor_role,
        summary=f"Incident {inc_id} ({inc.incident_type}, S{inc.severity}) created in {incident_data['region_id']}",
        region_id=incident_data["region_id"],
        incident_id=inc_id,
        payload={"incident": incident_data},
        data_origin=origin,
    )
    ws_manager.broadcast_sync(
        event_type="incident.created",
        payload={"incident": incident_data, "recommendation": rec},
        region_id=incident_data["region_id"],
        data_origin=origin,
    )

    return {"success": True, "incident": incident_data, "recommendation": rec}


def seed_region_incidents(region_id: str, disaster_type: str = "flood") -> List[Dict[str, Any]]:
    if mode_manager.requires_live_only():
        return []
    reg = region_manager.get_region(region_id)
    center = reg.get("center", {"lat": 25.4358, "lon": 81.8463})
    clat, clon = center["lat"], center["lon"]

    if disaster_type == "earthquake":
        templates = [
            ("P1", "trauma", f"Building facade collapse & structural rubble on arterial road, {reg.get('name', region_id)}", clat + 0.003, clon + 0.002, "trauma"),
            ("P2", "medical_emergency", f"Multiple crush injuries & trapped family, {reg.get('name', region_id)} Central", clat - 0.003, clon - 0.004, "icu"),
        ]
    elif disaster_type == "cyclone":
        templates = [
            ("P1", "water_rescue", f"Uprooted banyan tree blocking corridor with live 11kV powerlines, {reg.get('name', region_id)}", clat + 0.004, clon + 0.003, "trauma"),
            ("P2", "medical_emergency", f"Severe windstorm trauma & flying debris injury, {reg.get('name', region_id)}", clat - 0.002, clon + 0.005, "icu"),
        ]
    elif disaster_type == "landslide":
        templates = [
            ("P1", "water_rescue", f"Massive hillside rockfall blocking valley transit pass, {reg.get('name', region_id)}", clat + 0.005, clon - 0.002, "trauma"),
            ("P2", "medical_emergency", f"Stranded mountain passenger bus with injured evacuees, {reg.get('name', region_id)}", clat - 0.004, clon + 0.003, "trauma"),
        ]
    else:
        regional_templates = {
            "patna": [
                ("P1", "water_rescue", "Trapped family on ground floor near Ganga Embankment, Gandhi Ghat", 25.6180, 85.1600, "trauma"),
                ("P2", "medical_emergency", "Acute myocardial infarction & respiratory distress, Kankarbagh Colony", 25.5940, 85.1480, "icu"),
            ],
            "guwahati": [
                ("P1", "water_rescue", "Brahmaputra flash surge inundation in Bharalumukh lowlands", 26.1750, 91.7310, "trauma"),
                ("P2", "medical_emergency", "Cardiac emergency near Guwahati Railway Station, Panbazar", 26.1820, 91.7520, "icu"),
            ],
            "mumbai": [
                ("P1", "water_rescue", "Mithi River water breach near Kurla West, 45cm flooding", 19.0680, 72.8750, "trauma"),
                ("P2", "medical_emergency", "Dialysis patient transport during high-tide alert, Dadar East", 19.0190, 72.8450, "general"),
            ],
            "delhi": [
                ("P1", "water_rescue", "Yamuna floodplain breach at Kashmere Gate Monastery market", 28.6670, 77.2340, "trauma"),
                ("P2", "medical_emergency", "Pediatric respiratory emergency near ITO Vikas Marg", 28.6300, 77.2510, "icu"),
            ],
            "chennai": [
                ("P1", "water_rescue", "Adyar River overflow in Mudichur / Tambaram lowland", 13.0100, 80.2100, "trauma"),
                ("P2", "medical_emergency", "Severe trauma & cardiac arrest, Anna Salai corridor", 13.0600, 80.2520, "general"),
            ],
            "kolkata": [
                ("P1", "water_rescue", "Hooghly high-tide overflow near Nimtala Ghat Strand Road", 22.5930, 88.3560, "trauma"),
                ("P2", "medical_emergency", "ALS Ambulance transfer near Park Circus 7-point crossing", 22.5410, 88.3680, "icu"),
            ],
        }
        templates = regional_templates.get(region_id, [
            ("P1", "water_rescue", f"Riverbank flash flood rescue in {reg.get('name', region_id)}", clat + 0.005, clon + 0.008, "trauma"),
            ("P2", "medical_emergency", f"Urgent cardiac emergency in central {reg.get('name', region_id)}", clat - 0.004, clon - 0.005, "icu"),
        ])

    seeded = []
    for sev, itype, desc, lat, lon, spec in templates:
        inc_data = {
            "id": f"INC-{region_id[:3].upper()}-{uuid.uuid4().hex[:4].upper()}",
            "region_id": region_id,
            "lat": lat,
            "lon": lon,
            "incident_type": itype,
            "disaster_type": disaster_type,
            "severity": 4 if sev == "P1" else 3,
            "required_specialty": spec,
            "description": desc,
            "status": "pending",
            "data_origin": "simulation",
        }
        save_incident(inc_data)
        seeded.append(inc_data)
    return seeded


@app.get("/incidents")
def list_incidents(
    region_id: Optional[str] = Query(None),
    disaster_type: str = Query("flood"),
):
    all_inc = mode_manager.filter_records_for_mode(get_all_incidents())
    if region_id:
        filtered = [i for i in all_inc if i.get("region_id") == region_id]
        if not filtered and mode_manager.allows_synthetic():
            filtered = mode_manager.filter_records_for_mode(
                seed_region_incidents(region_id, disaster_type=disaster_type)
            )
        return {"success": True, "mode": mode_manager.mode, "incidents": filtered}
    return {"success": True, "mode": mode_manager.mode, "incidents": all_inc}


@app.post("/incidents/{incident_id}/claim")
def claim_incident_endpoint(
    incident_id: str,
    req: IncidentClaimRequest,
    user: Dict[str, Any] = Depends(require_roles("dispatcher", "commander", "admin")),
):
    res = claim_incident(
        incident_id=incident_id,
        actor_id=user["sub"],
        actor_role=user["role"],
        ttl_minutes=req.ttl_minutes,
        force_override=req.force_override,
    )
    inc = res["incident"]
    region_id = inc.get("region_id", "prayagraj")
    if dispatch_engine.region_id != region_id:
        dispatch_engine.switch_region(region_id)
    reopt = dispatch_engine.reoptimize_active_dispatches(
        active_missions=updater.active_missions,
        pending_incidents=[i for i in get_all_incidents() if i.get("region_id") == region_id],
        trigger_reason=f"Incident {incident_id} claimed by {user['sub']}",
        scenario_id=updater.active_scenario_id,
        start_hour=updater.current_hour,
        actor_id=user["sub"],
    )
    res["reoptimization"] = reopt
    return res


@app.post("/incidents/{incident_id}/release")
def release_incident_endpoint(
    incident_id: str,
    user: Dict[str, Any] = Depends(require_roles("dispatcher", "commander", "admin")),
):
    return release_incident(
        incident_id=incident_id,
        actor_id=user["sub"],
        actor_role=user["role"],
    )


@app.patch("/incidents/{incident_id}/priority")
def update_incident_priority_endpoint(
    incident_id: str,
    req: IncidentPriorityRequest,
    user: Dict[str, Any] = Depends(require_roles("dispatcher", "commander", "admin")),
):
    res = update_incident_priority(
        incident_id=incident_id,
        severity=req.severity,
        actor_id=user["sub"],
        actor_role=user["role"],
        reason=req.reason,
    )
    # Re-evaluate dispatch optimization on priority change
    reopt = dispatch_engine.reoptimize_active_dispatches(
        active_missions=updater.active_missions,
        pending_incidents=get_all_incidents(),
        trigger_reason=f"Incident {incident_id} severity changed to S{req.severity}",
        scenario_id=updater.active_scenario_id,
        start_hour=updater.current_hour,
        actor_id=user["sub"],
    )
    res["reoptimization"] = reopt
    return res


@app.post("/incidents/{incident_id}/resolve")
def resolve_incident_endpoint(
    incident_id: str,
    req: IncidentResolveRequest,
    user: Dict[str, Any] = Depends(require_roles("dispatcher", "commander", "admin")),
):
    return resolve_incident(
        incident_id=incident_id,
        actor_id=user["sub"],
        actor_role=user["role"],
        resolution_notes=req.resolution_notes or "Resolved",
    )


@app.get("/command-center/state")
def get_command_center_overview(region_id: Optional[str] = Query(None)):
    return {
        "success": True,
        **get_command_center_state(region_id=region_id),
        "pending_reoptimizations": dispatch_engine.list_proposals(status_filter="pending"),
        "reoptimization_proposals": dispatch_engine.list_proposals(),
        "pending_route_confirmations": live_tracker.get_pending_confirmations(),
    }


@app.get("/command-center/activity")
def get_command_activity(region_id: Optional[str] = Query(None), limit: int = Query(50, ge=1, le=200)):
    return {"success": True, "activity": get_activity_feed(region_id=region_id, limit=limit)}


@app.get("/command-center/assignments")
def get_command_assignment_history(incident_id: Optional[str] = Query(None)):
    return {"success": True, "assignments": get_assignment_history(incident_id=incident_id)}


@app.post("/dispatch/reoptimize")
def trigger_dynamic_reoptimization(
    region_id: str = Query("prayagraj"),
    reason: str = Query("Manual dispatcher optimization run"),
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    if user and user.get("role") not in ("dispatcher", "commander", "admin"):
        raise HTTPException(status_code=403, detail="Dispatcher, commander, or admin role required")
    if dispatch_engine.region_id != region_id:
        dispatch_engine.switch_region(region_id)
    res = dispatch_engine.reoptimize_active_dispatches(
        active_missions=updater.active_missions,
        pending_incidents=[i for i in get_all_incidents() if i.get("region_id") == region_id],
        trigger_reason=reason,
        scenario_id=updater.active_scenario_id,
        start_hour=updater.current_hour,
        actor_id=user["sub"] if user else "dispatcher",
    )
    return {"success": True, **res}


@app.get("/dispatch/proposals")
def list_reoptimization_proposals(status: Optional[str] = Query(None)):
    return {"success": True, "proposals": dispatch_engine.list_proposals(status_filter=status)}


@app.post("/dispatch/proposals/{proposal_id}/decide")
def decide_reoptimization_proposal(
    proposal_id: str,
    req: ReoptimizationDecisionRequest,
    user: Dict[str, Any] = Depends(require_roles("dispatcher", "commander", "admin")),
):
    try:
        return dispatch_engine.decide_reoptimization_proposal(
            proposal_id=proposal_id,
            decision=req.decision,
            actor_id=user["sub"],
            actor_role=user["role"],
            active_missions=updater.active_missions,
            notes=req.notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# ----------------- CIVILIAN SAFETY & SOS (MODULE 9) -----------------

@app.post("/civilian/sos")
def civilian_sos_report(req: CivilianSOSRequest, request: Request):
    enforce_rate_limit(request, scope="sos", limit=20)
    if not req.user_confirmed:
        raise HTTPException(status_code=400, detail="SOS requires explicit user confirmation")

    sos_res = emergency_services.submit_sos(
        region_id=req.region_id,
        lat=req.lat,
        lon=req.lon,
        hazard_type=req.hazard_type,
        description=req.description,
        contact_phone=req.contact_phone,
        user_confirmed=req.user_confirmed,
        gps_permission=req.gps_permission,
        emergency_contacts=req.emergency_contacts,
        enable_live_share=req.enable_live_share,
        data_origin="live",
    )

    inc_id = sos_res["sos_id"]
    inc_data = {
        "id": inc_id,
        "region_id": req.region_id,
        "lat": req.lat,
        "lon": req.lon,
        "incident_type": "water_rescue" if req.hazard_type in ["flooded_road", "landslide"] else "trauma",
        "disaster_type": req.disaster_type,
        "severity": 4,
        "required_specialty": "trauma",
        "description": f"Civilian SOS Report: {req.hazard_type.replace('_', ' ').title()} - {req.description or 'Immediate civilian assistance requested'}",
        "status": "pending",
        "contact_phone": req.contact_phone,
        "data_origin": "live",
    }
    save_incident(inc_data)

    # Register as pending citizen report (requires verification before modifying official road graph)
    submit_field_report(
        region_id=req.region_id,
        reporter_id=req.contact_phone or "citizen_public",
        reporter_callsign="CITIZEN-SOS",
        reporter_role="citizen",
        report_type="citizen_sos_hazard",
        hazard_type=req.hazard_type,
        lat=req.lat,
        lon=req.lon,
        severity=4,
        description=inc_data["description"],
        data_origin="live",
    )

    ws_manager.broadcast_sync(
        event_type="citizen.report",
        payload={"incident": inc_data, "sos_id": inc_id},
        region_id=req.region_id,
    )

    return {
        "success": True,
        "sos_id": inc_id,
        "message": "Civilian SOS registered. Emergency dispatch alerted.",
        "incident": inc_data,
        **sos_res,
    }


@app.post("/civilian/location-share/{token}")
def update_civilian_location_share(token: str, req: LocationShareUpdateRequest):
    updated = emergency_services.update_live_share(
        token=token, lat=req.lat, lon=req.lon, accuracy_m=req.accuracy_m, active=req.active
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Location share token not found")
    return {"success": True, "share": updated}


@app.get("/civilian/location-share/{token}")
def get_civilian_location_share(token: str):
    share = emergency_services.get_live_share(token)
    if not share:
        raise HTTPException(status_code=404, detail="Location share token not found")
    return {"success": True, "share": share}


@app.get("/civilian/safety-summary")
def get_civilian_safety_summary(region_id: str = Query("prayagraj"), disaster_type: str = Query("flood")):
    alerts_info = evaluate_predictive_route_alerts(
        region_id=region_id,
        vehicle_class="ambulance",
        scenario_id=updater.active_scenario_id,
        current_hour=updater.current_hour,
    )
    shelters = emergency_services.list_shelters(region_id=region_id)
    hospitals = emergency_services.get_hospitals_directory(region_id=region_id)
    hazard_info = hazard_registry.get(disaster_type).to_catalog_entry()
    return {
        "success": True,
        "region_id": region_id,
        "operating_mode": mode_manager.mode,
        "local_hazard": hazard_info,
        "nearby_warnings": alerts_info.get("alerts", []),
        "shelters": shelters,
        "hospitals": hospitals,
        "emergency_contacts": hazard_info.get("emergency_contacts", []),
    }


@app.get("/incidents/{incident_id}/recommendation")
def get_recommendation(incident_id: str):
    inc = get_incident_by_id(incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")

    rec = dispatch_engine.recommend_for_incident(
        incident=inc,
        scenario_id=updater.active_scenario_id,
        start_hour=updater.current_hour,
    )
    return {"incident": inc, "recommendation": rec}


@app.post("/incidents/{incident_id}/override")
def override_dispatch(
    incident_id: str,
    payload: OverrideDispatchRequest,
    user: Dict[str, Any] = Depends(require_roles("dispatcher", "commander", "admin")),
):
    inc = get_incident_by_id(incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    if not inc.get("claimed_by"):
        raise HTTPException(status_code=409, detail="Incident must be claimed before manual dispatch override")
    if not payload.unit_id or not payload.hospital_id:
        raise HTTPException(status_code=400, detail="Both unit_id and hospital_id are required")

    inc_region = inc.get("region_id", "prayagraj")
    if dispatch_engine.region_id != inc_region:
        dispatch_engine.switch_region(inc_region)
    if router.region_id != inc_region:
        router.switch_region(inc_region)

    unit = next((u for u in dispatch_engine.fleet if u["unit_id"] == payload.unit_id), None)
    hospital = next((h for h in dispatch_engine.hospitals if h["id"] == payload.hospital_id), None)
    if not unit or not hospital:
        raise HTTPException(status_code=400, detail="Invalid unit or hospital ID")

    triplet = dispatch_engine.evaluate_triplet(
        incident=inc,
        unit=unit,
        hospital=hospital,
        scenario_id=updater.active_scenario_id,
        start_hour=updater.current_hour,
    )
    if not triplet:
        raise HTTPException(status_code=400, detail="Selected unit or hospital is not feasible for this incident")

    expl = f"Manual Dispatcher Override: Assigned {unit['display_name']} and destination {hospital['name']}. Total ETA: {triplet['total_eta_min']}m."
    override_rec = {
        "success": True,
        "incident_id": incident_id,
        "recommended_unit": unit,
        "recommended_hospital": hospital,
        "total_eta_minutes": triplet["total_eta_min"],
        "combined_reliability_pct": triplet["combined_reliability_pct"],
        "explanation": expl,
        "primary_route": {
            "coordinates": triplet["leg1"]["primary_route"]["coordinates"] + triplet["leg2"]["primary_route"]["coordinates"],
            "path_nodes": triplet["leg1"]["primary_route"].get("path_nodes", []),
            "overall_reliability_pct": triplet["combined_reliability_pct"],
            "eta_minutes": triplet["total_eta_min"],
            "distance_km": triplet["total_distance_km"],
        },
        "backup_route": {
            "coordinates": triplet["leg1"]["backup_route"]["coordinates"] + triplet["leg2"]["backup_route"]["coordinates"],
            "overall_reliability_pct": round((triplet["leg1"]["backup_route"]["overall_reliability_pct"] * triplet["leg2"]["backup_route"]["overall_reliability_pct"]) / 100.0, 1),
            "eta_minutes": round(triplet["leg1"]["backup_route"]["total_duration_minutes"] + triplet["leg2"]["backup_route"]["total_duration_minutes"], 1),
            "distance_km": round(triplet["leg1"]["backup_route"]["total_distance_km"] + triplet["leg2"]["backup_route"]["total_distance_km"], 2),
        },
    }

    updater.register_mission(inc, override_rec)
    actor_id = user["sub"] if user else "dispatcher_override"
    record_assignment_history(
        incident_id=incident_id,
        unit_id=unit["unit_id"],
        hospital_id=hospital["id"],
        assigned_by=actor_id,
        action="manual_override",
        eta_minutes=triplet["total_eta_min"],
        reliability_pct=triplet["combined_reliability_pct"],
        reason=expl,
    )
    ws_manager.broadcast_sync(
        event_type="dispatch.assigned",
        payload={"incident_id": incident_id, "recommendation": override_rec, "assigned_by": actor_id},
        region_id=inc.get("region_id"),
    )

    return {"success": True, "message": "Dispatcher override applied successfully.", "recommendation": override_rec}


# ----------------- ADVANCED FIELD CREW REPORTING (MODULE 5) -----------------

@app.post("/reports/field")
async def create_field_report(
    request: Request,
    region_id: str = Form("prayagraj"),
    reporter_callsign: str = Form("CREW-01"),
    report_type: str = Form("road_hazard"),
    hazard_type: str = Form("flooded_road"),
    u_node: Optional[str] = Form(None),
    v_node: Optional[str] = Form(None),
    lat: Optional[float] = Form(None),
    lon: Optional[float] = Form(None),
    water_depth_cm: Optional[float] = Form(None),
    vehicle_accessibility: str = Form("impassable"),
    severity: int = Form(3),
    description: str = Form(""),
    client_report_id: Optional[str] = Form(None),
    reported_at: Optional[str] = Form(None),
    photo: Optional[UploadFile] = File(None),
    voice_note: Optional[UploadFile] = File(None),
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    enforce_rate_limit(request, scope="field_report", limit=40)
    if user and report_type != "citizen_observation" and user.get("role") not in ("field_crew", "dispatcher", "commander", "admin"):
        raise HTTPException(status_code=403, detail="Only field crews or command staff can submit crew reports")

    # Allow idempotent replay by client_report_id even if lat/lon were omitted on retry
    existing = bool(client_report_id and any(r.get("client_report_id") == client_report_id for r in list_reports()))
    if not existing and (lat is None or lon is None) and (not u_node or not v_node):
        raise HTTPException(status_code=422, detail="Report location (lat, lon) is required")

    photo_path = await validate_and_save_upload(photo, kind="photo") if photo else None
    voice_path = await validate_and_save_upload(voice_note, kind="audio") if voice_note else None

    saved = submit_field_report(
        region_id=region_id,
        reporter_id=user["sub"] if user else reporter_callsign,
        reporter_callsign=reporter_callsign,
        reporter_role=user["role"] if user else "field_crew",
        report_type=report_type,
        hazard_type=hazard_type,
        u_node=u_node,
        v_node=v_node,
        lat=lat,
        lon=lon,
        water_depth_cm=water_depth_cm,
        vehicle_accessibility=vehicle_accessibility,
        severity=severity,
        description=description,
        photo_path=photo_path,
        voice_note_path=voice_path,
        client_report_id=client_report_id,
        reported_at=reported_at,
        create_linked_incident=True,
        data_origin="live",
    )
    return {"success": True, "report": saved}


@app.get("/reports/field")
def list_field_reports_endpoint(
    region_id: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
):
    return {"success": True, "reports": list_reports(region_id=region_id, status_filter=status, limit=limit)}


@app.post("/reports/field/{report_id}/verify")
def verify_field_report_endpoint(
    report_id: str,
    req: FieldReportVerifyRequest,
    user: Dict[str, Any] = Depends(require_roles("dispatcher", "commander", "admin")),
):
    try:
        res = verify_field_report(
            report_id=report_id,
            new_status=req.status,
            verifier_id=user["sub"],
            verifier_role=user["role"],
            notes=req.notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    if res.get("graph_updated"):
        alerts = live_tracker.evaluate_all_active_missions_safety(reason=f"Verified field report {report_id}")
        res["route_safety_alerts"] = alerts
        res["reoptimization"] = dispatch_engine.reoptimize_active_dispatches(
            active_missions=updater.active_missions,
            pending_incidents=get_all_incidents(),
            trigger_reason=f"Verified field report {report_id}",
            scenario_id=updater.active_scenario_id,
            start_hour=updater.current_hour,
            actor_id=user["sub"],
        )
    return res


@app.get("/reports/ml-feedback")
def get_ml_feedback_endpoint(limit: int = Query(100, ge=1, le=500)):
    return {"success": True, **list_ml_feedback(limit=limit)}


@app.get("/reports/media/{filename}")
def get_uploaded_media(filename: str):
    safe_path = (UPLOAD_DIR / Path(filename).name).resolve()
    if UPLOAD_DIR.resolve() not in safe_path.parents or not safe_path.exists():
        raise HTTPException(status_code=404, detail="Media file not found")
    return FileResponse(safe_path)


# ----------------- SCENARIO & LEGACY BLOCKED-ROAD ENDPOINTS -----------------

@app.get("/status")
def get_system_status():
    return {**updater.get_status(), "operating_mode": mode_manager.mode}


@app.post("/scenario/advance")
def advance_scenario(req: ScenarioAdvanceRequest):
    result = updater.advance_scenario(hours_delta=req.hours_delta)
    ws_manager.broadcast_sync(
        event_type="flood.prediction_updated",
        payload=result,
        region_id=router.region_id,
        data_origin="simulation",
    )
    if result.get("triggered_alerts"):
        for alert in result["triggered_alerts"]:
            ws_manager.broadcast_sync(event_type="alert.created", payload=alert, region_id=router.region_id, data_origin="simulation")
    return result


@app.post("/scenario/select")
def select_scenario(req: ScenarioSelectRequest):
    result = updater.set_scenario(scenario_id=req.scenario_id, start_hour=req.start_hour)
    ws_manager.broadcast_sync(
        event_type="flood.prediction_updated",
        payload=result,
        region_id=router.region_id,
        data_origin="simulation",
    )
    return {"success": True, "status": result}


@app.post("/reports/blocked-road")
def report_blocked_road(report: BlockedRoadReportRequest):
    result = updater.report_road_block(
        u_node=report.u_node,
        v_node=report.v_node,
        reason=report.reason,
        reporter_callsign=report.reporter_callsign,
    )
    ws_manager.broadcast_sync(
        event_type="road.closed",
        payload=result,
        region_id=router.region_id,
    )
    live_tracker.evaluate_all_active_missions_safety(reason=report.reason)
    reopt = dispatch_engine.reoptimize_active_dispatches(
        active_missions=updater.active_missions,
        pending_incidents=[i for i in get_all_incidents() if i.get("region_id") == router.region_id],
        trigger_reason=f"Blocked road reported ({report.u_node} <-> {report.v_node}): {report.reason}",
        scenario_id=updater.active_scenario_id,
        start_hour=updater.current_hour,
        actor_id=report.reporter_callsign,
    )
    result["reoptimization"] = reopt
    return result


@app.get("/alerts")
def get_alerts(
    region_id: Optional[str] = Query(None),
    vehicle: str = Query("car"),
):
    active_alerts = updater.get_alerts()
    if region_id:
        pred = evaluate_predictive_route_alerts(
            region_id=region_id,
            vehicle_class=vehicle,
            scenario_id=updater.active_scenario_id,
            current_hour=updater.current_hour,
        )
        return {
            "success": True,
            "alerts": active_alerts,
            "route_alerts": pred.get("alerts", []),
            "data_sufficiency": pred.get("data_sufficiency", "insufficient"),
            "generated_at": pred.get("generated_at"),
        }
    return {"success": True, "alerts": active_alerts}


# ----------------- V1 TRAVELLER API CONTRACT (/reports, /places, /shares) -----------------

@app.post("/reports")
def create_traveller_report(
    payload: Dict[str, Any],
    request: Request,
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    """V1 Traveller report submission: returns ID + pending status; masks exact GPS in public feeds."""
    enforce_rate_limit(request, scope="v1_report", limit=30)
    region_id = payload.get("region_id") or "prayagraj"
    lat = payload.get("lat")
    lon = payload.get("lon")
    if lat is None or lon is None:
        raise HTTPException(status_code=400, detail="lat and lon are required")
    res = submit_field_report(
        reporter_id=user["sub"] if user else "guest-anon",
        reporter_role=user["role"] if user else "citizen",
        region_id=region_id,
        reporter_callsign=user["sub"] if user else (payload.get("reporter_callsign") or "GUEST"),
        report_type=payload.get("report_type") or "citizen_observation",
        hazard_type=payload.get("hazard_type") or "waterlogging",
        u_node=payload.get("u_node"),
        v_node=payload.get("v_node"),
        lat=float(lat),
        lon=float(lon),
        water_depth_cm=float(payload["water_depth_cm"]) if payload.get("water_depth_cm") is not None else None,
        vehicle_accessibility=payload.get("vehicle_accessibility") or "caution",
        severity=int(payload.get("severity") or 3),
        description=str(payload.get("description") or ""),
        client_report_id=payload.get("client_report_id"),
        reported_at=payload.get("reported_at"),
    )
    rep = res if isinstance(res, dict) else {}
    return {
        "success": True,
        "id": rep.get("id"),
        "status": rep.get("verification_status", "pending"),
        "evidence_tier": "citizen_report",
        "map_label": "Orange / Reported",
        "report": rep,
    }


@app.get("/reports")
def list_public_reports(
    region_id: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    """Public feed masks exact GPS to ~1 km (2 decimals); staff roles receive full coordinates."""
    is_staff = bool(user and user.get("role") in ("field_crew", "dispatcher", "commander", "admin"))
    rows = list_reports(region_id=region_id, status_filter=status, limit=limit)
    sanitized = []
    for r in rows:
        item = dict(r)
        if not is_staff:
            if item.get("lat") is not None:
                item["lat"] = round(float(item["lat"]), 2)
            if item.get("lon") is not None:
                item["lon"] = round(float(item["lon"]), 2)
            item["gps_precision"] = "area_masked"
        sanitized.append(item)
    return {"success": True, "reports": sanitized}


@app.patch("/reports/{report_id}")
def patch_verify_report(
    report_id: str,
    payload: Dict[str, Any],
    user: Dict[str, Any] = Depends(require_roles("dispatcher", "commander", "admin")),
):
    """Operator review endpoint with source & reason audit logging."""
    new_status = payload.get("status", "verified")
    source = payload.get("source") or "operator_review"
    reason = payload.get("reason") or payload.get("notes") or ""
    notes = f"[{source}] {reason}".strip()
    try:
        res = verify_field_report(
            report_id=report_id,
            new_status=new_status,
            verifier_id=user["sub"],
            verifier_role=user["role"],
            notes=notes,
        )
        return {"success": True, **res}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/places")
def get_nearby_places(
    region_id: str = Query("prayagraj"),
    lat: Optional[float] = Query(None),
    lon: Optional[float] = Query(None),
    max_km: float = Query(35.0, ge=1.0, le=200.0),
):
    """Returns nearby hospitals and shelters with honest distance type and bed availability."""
    from raksh_path.core.road_graph import haversine_distance_m

    reg = region_manager.get_region(region_id)
    ref_lat = lat if lat is not None else reg.get("center", {}).get("lat", 25.4358)
    ref_lon = lon if lon is not None else reg.get("center", {}).get("lon", 81.8463)

    hospitals = emergency_services.get_hospitals_directory(region_id=region_id)
    shelters = emergency_services.list_shelters(region_id=region_id)

    places = []
    for h in hospitals:
        if h.get("lat") is None or h.get("lon") is None:
            continue
        dist_km = round(haversine_distance_m(ref_lat, ref_lon, float(h["lat"]), float(h["lon"])) / 1000.0, 2)
        if dist_km > max_km:
            continue
        verified = bool(h.get("bed_availability_verified", False))
        reception = h.get("reception_phone") or h.get("phone") or h.get("contact")
        if str(reception or "").strip() in ("108", "112", "1078"):
            reception = None
        places.append({
            "id": h.get("id"),
            "kind": "hospital",
            "name": h.get("name"),
            "lat": h.get("lat"),
            "lon": h.get("lon"),
            "distance_km": dist_km,
            "distance_type": "straight_line",
            "address": h.get("address") or f"{reg.get('name', region_id)}, {reg.get('state', '')}".strip(", "),
            "reception_phone": reception,
            "phone": reception,
            "emergency_helplines": ["112", "108"],
            "availability_status": "Verified capacity" if verified else "Availability not verified — call hospital to confirm.",
            "last_verified_at": h.get("last_verified_at") or None,
            "bed_availability_verified": verified,
            "live_beds": {
                "trauma": h.get("trauma_beds_available"),
                "icu": h.get("icu_beds_available"),
                "general": h.get("general_beds_available"),
            } if verified else "Unknown",
        })

    for s in shelters:
        if s.get("lat") is None or s.get("lon") is None:
            continue
        dist_km = round(haversine_distance_m(ref_lat, ref_lon, float(s["lat"]), float(s["lon"])) / 1000.0, 2)
        if dist_km > max_km:
            continue
        places.append({
            "id": s.get("id"),
            "kind": "shelter",
            "name": s.get("name"),
            "lat": s.get("lat"),
            "lon": s.get("lon"),
            "distance_km": dist_km,
            "distance_type": "straight_line",
            "address": s.get("address") or f"{reg.get('name', region_id)}, {reg.get('state', '')}".strip(", "),
            "phone": s.get("phone") or "1077",
            "status": s.get("status") or "Unknown",
            "district": reg.get("name", region_id),
            "last_verified_at": s.get("updated_at"),
        })

    places.sort(key=lambda x: x["distance_km"])
    return {"success": True, "region_id": region_id, "places": places}


@app.post("/shares")
def create_family_trip_share(payload: Dict[str, Any]):
    """Creates a short-lived, high-entropy family trip share token."""
    import secrets
    from datetime import timedelta
    from raksh_path.db.database import upsert_location_share

    lat = payload.get("lat")
    lon = payload.get("lon")
    if lat is None or lon is None:
        raise HTTPException(status_code=400, detail="lat and lon are required")
    try:
        lat, lon = float(lat), float(lon)
        accuracy = float(payload["accuracy_m"]) if payload.get("accuracy_m") is not None else None
        duration_min = max(5, min(240, int(payload.get("duration_minutes") or 60)))
    except (TypeError, ValueError, OverflowError):
        raise HTTPException(status_code=422, detail="Invalid share parameters")
    if not (-90 <= lat <= 90 and -180 <= lon <= 180) or (
        accuracy is not None and not 0 <= accuracy < float("inf")
    ):
        raise HTTPException(status_code=422, detail="Invalid position")
    now = datetime.now(timezone.utc)
    token = secrets.token_urlsafe(24)
    record = upsert_location_share({
        "token": token,
        "sos_id": None,
        "lat": float(lat),
        "lon": float(lon),
        "accuracy_m": accuracy,
        "authorized_contacts": payload.get("contacts") or [],
        "active": True,
        "updated_at": now.isoformat(),
        "expires_at": (now + timedelta(minutes=duration_min)).isoformat(),
    })
    return {"success": True, "share_id": token, "token": token, "share": record}


@app.get("/shares/{share_id}")
def get_family_trip_share(share_id: str):
    """Returns active, non-expired share coordinates; revoked/expired links return 410 Gone."""
    from fastapi.responses import JSONResponse
    share = emergency_services.get_live_share(share_id)
    if not share:
        raise HTTPException(status_code=404, detail="Share link not found")
    is_expired = False
    try:
        exp = datetime.fromisoformat(str(share["expires_at"]).replace("Z", "+00:00"))
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        is_expired = exp <= datetime.now(timezone.utc)
    except Exception:
        is_expired = True
    if not share.get("active") or is_expired:
        link_status = "expired" if is_expired else "revoked"
        return JSONResponse(
            status_code=410,
            content={
                "success": False,
                "coordinates_available": False,
                "link_status": link_status,
                "detail": "This sharing link has expired." if is_expired else "Location sharing was stopped by the traveller.",
            },
        )
    return {"success": True, "coordinates_available": True, "link_status": "active", "share": share}


@app.patch("/shares/{share_id}")
def update_family_trip_share(share_id: str, req: LocationShareUpdateRequest):
    if not isinstance(get_family_trip_share(share_id), dict):
        raise HTTPException(status_code=410, detail="Share link has been stopped or expired")
    updated = emergency_services.update_live_share(
        token=share_id, lat=req.lat, lon=req.lon, accuracy_m=req.accuracy_m, active=req.active
    )
    return {"success": True, "share": updated}


@app.delete("/shares/{share_id}")
def revoke_family_trip_share(share_id: str):
    """Immediately invalidates a family trip share link on Stop / End Trip."""
    share = emergency_services.get_live_share(share_id)
    if not share:
        raise HTTPException(status_code=404, detail="Share link not found")
    emergency_services.update_live_share(
        token=share_id,
        lat=float(share["lat"]),
        lon=float(share["lon"]),
        accuracy_m=share.get("accuracy_m"),
        active=False,
    )
    return {"success": True, "revoked": True, "coordinates_available": False}


# ----------------- SIMULATION RESULTS -----------------

@app.get("/simulation/results")
def get_simulation_results():
    from raksh_path.simulation.sim_engine import load_or_run_simulation
    return load_or_run_simulation()

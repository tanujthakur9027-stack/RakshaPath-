"""
Security, Role-Based Access Control (RBAC), Rate Limiting, Secure Uploads,
and Audit Logging for RakshaPath 3.0.
"""
import os
import re
import time
import uuid
import json
import hmac
import hashlib
import logging
import sqlite3
from pathlib import Path
from datetime import datetime, timedelta, timezone
from collections import defaultdict, deque
from typing import Dict, Any, List, Optional, Tuple, Set

import jwt
from fastapi import Depends, HTTPException, Header, Request, UploadFile, status

from raksh_path.config import DATA_DIR, DB_PATH

logger = logging.getLogger("raksh_path.security")

# Ephemeral secret if env var not set; deterministic enough within process lifetime
_DEFAULT_DEV_SECRET = os.environ.get("RAKSHAPATH_JWT_SECRET") or f"rakshapath-dev-{uuid.uuid4().hex}"
JWT_ALGORITHM = "HS256"
TOKEN_TTL_HOURS = 12

UPLOAD_DIR = DATA_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_AUDIO_EXTS = {".webm", ".ogg", ".wav", ".mp3", ".m4a"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB

# Role Groups A-E (backwards-compatible with original 5 roles)
ROLES = (
    # Group A - Public
    "citizen", "traveller", "rider", "individual_driver",
    # Group B - Government & Public Transport
    "field_crew", "dispatcher", "transport_officer", "depot_manager",
    "district_officer", "commander", "gov_admin",
    # Group C - Company / Enterprise
    "company_driver", "delivery_partner", "fleet_manager", "safety_officer", "company_admin",
    # Group D - Healthcare
    "ambulance_crew", "ambulance_dispatcher", "hospital_operator", "hospital_admin",
    # Group E - Platform
    "tech_operator", "admin",
)

# Map legacy UI role display labels to canonical RBAC roles
ROLE_ALIAS_MAP: Dict[str, str] = {
    "citizen": "citizen",
    "traveller": "citizen",
    "rider": "citizen",
    "individual_driver": "citizen",
    "civilian evacuee": "citizen",
    "public citizen": "citizen",
    "field_crew": "field_crew",
    "fleet ambulance driver": "field_crew",
    "rescue crew": "field_crew",
    "dispatcher": "dispatcher",
    "ems trauma dispatcher": "dispatcher",
    "civil defense coordinator": "dispatcher",
    "transport_officer": "transport_officer",
    "depot_manager": "depot_manager",
    "district_officer": "district_officer",
    "commander": "commander",
    "gov_admin": "gov_admin",
    "ndrf tactical lead": "commander",
    "sdrf disaster commander": "commander",
    "company_driver": "company_driver",
    "delivery_partner": "delivery_partner",
    "fleet_manager": "fleet_manager",
    "safety_officer": "safety_officer",
    "company_admin": "company_admin",
    "ambulance_crew": "ambulance_crew",
    "ambulance_dispatcher": "ambulance_dispatcher",
    "hospital_operator": "hospital_operator",
    "hospital_admin": "hospital_admin",
    "tech_operator": "tech_operator",
    "admin": "admin",
    "administrator": "admin",
    "field reviewer / evaluator": "commander",
    "field evaluator alpha": "commander",
}

ROLE_PERMISSIONS: Dict[str, Set[str]] = {
    "citizen": {
        "read:public",
        "create:sos",
        "create:citizen_report",
        "share:own_location",
    },
    "field_crew": {
        "read:public",
        "read:incidents",
        "read:fleet",
        "update:own_gps",
        "create:field_report",
        "confirm:route_change",
    },
    "dispatcher": {
        "read:public",
        "read:incidents",
        "read:fleet",
        "create:incident",
        "claim:incident",
        "update:incident_priority",
        "assign:dispatch",
        "approve:reoptimization",
        "verify:field_report",
        "update:shelter",
        "read:audit_basic",
    },
    "commander": {
        "read:public",
        "read:incidents",
        "read:fleet",
        "create:incident",
        "claim:incident",
        "override:lock",
        "update:incident_priority",
        "assign:dispatch",
        "approve:reoptimization",
        "verify:field_report",
        "update:shelter",
        "switch:operating_mode",
        "read:national_dashboard",
        "read:audit_full",
        "read:ops_status",
    },
    "admin": {
        "read:public",
        "read:incidents",
        "read:fleet",
        "create:incident",
        "claim:incident",
        "override:lock",
        "update:incident_priority",
        "assign:dispatch",
        "approve:reoptimization",
        "verify:field_report",
        "update:shelter",
        "switch:operating_mode",
        "read:national_dashboard",
        "read:audit_full",
        "read:ops_status",
        "manage:sensors",
        "manage:system",
    },
    "transport_officer": {"read:public", "read:incidents", "read:transport", "manage:transport_disruption", "approve:bus_diversion", "read:audit_basic"},
    "depot_manager": {"read:public", "read:incidents", "read:transport", "manage:depot_buses", "notify:drivers"},
    "district_officer": {"read:public", "read:incidents", "read:fleet", "read:transport", "verify:field_report", "manage:road_closures", "read:audit_basic"},
    "gov_admin": {"read:public", "read:incidents", "read:fleet", "read:transport", "manage:road_closures", "read:national_dashboard", "read:audit_full"},
    "company_driver": {"read:public", "read:own_company_journey", "update:own_gps"},
    "delivery_partner": {"read:public", "read:own_company_journey", "update:own_gps"},
    "fleet_manager": {"read:public", "read:company_fleet", "manage:company_fleet", "manage:company_zones", "read:company_analytics"},
    "safety_officer": {"read:public", "read:company_fleet", "manage:company_zones", "read:company_analytics", "review:delay_evidence"},
    "company_admin": {"read:public", "read:company_fleet", "manage:company_fleet", "manage:company_zones", "manage:company_api_keys", "read:company_analytics", "review:delay_evidence"},
    "ambulance_crew": {"read:public", "read:assigned_ambulance", "update:own_gps", "update:ambulance_status"},
    "ambulance_dispatcher": {"read:public", "read:ambulance_fleet", "assign:ambulance", "read:incidents"},
    "hospital_operator": {"read:public", "manage:own_hospital"},
    "hospital_admin": {"read:public", "manage:own_hospital", "read:audit_basic"},
    "tech_operator": {"read:public", "read:ops_status", "read:audit_full", "manage:sensors"},
}


def normalize_role(role: Optional[str]) -> str:
    if not role:
        return "citizen"
    key = role.strip().lower()
    return ROLE_ALIAS_MAP.get(key, "citizen")


def get_permissions_for_role(role: str) -> List[str]:
    canonical = normalize_role(role)
    return sorted(ROLE_PERMISSIONS.get(canonical, ROLE_PERMISSIONS["citizen"]))


def has_permission(role: str, permission: str) -> bool:
    canonical = normalize_role(role)
    return permission in ROLE_PERMISSIONS.get(canonical, set())


def create_access_token(
    user_id: str,
    role: str,
    display_name: Optional[str] = None,
    unit_id: Optional[str] = None,
    roles: Optional[List[str]] = None,
    organization_id: Optional[str] = None,
    jurisdiction_id: Optional[str] = None,
    facility_id: Optional[str] = None,
    is_demo: bool = False,
    ttl_minutes: int = 15,
) -> Tuple[str, Dict[str, Any]]:
    canonical_role = normalize_role(role)
    assigned_roles = [normalize_role(r) for r in (roles or [canonical_role])]
    if canonical_role not in assigned_roles:
        assigned_roles.append(canonical_role)
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=ttl_minutes)
    payload = {
        "jti": uuid.uuid4().hex,
        "sub": user_id,
        "role": canonical_role,
        "roles": assigned_roles,
        "display_name": display_name or user_id,
        "unit_id": unit_id,
        "organization_id": organization_id,
        "jurisdiction_id": jurisdiction_id,
        "facility_id": facility_id,
        "is_demo": is_demo,
        "permissions": get_permissions_for_role(canonical_role),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    token = jwt.encode(payload, _DEFAULT_DEV_SECRET, algorithm=JWT_ALGORITHM)
    return token, payload


def create_refresh_token(user_id: str, role: str, ttl_hours: int = 24) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "role": normalize_role(role),
        "type": "refresh",
        "jti": uuid.uuid4().hex,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=ttl_hours)).timestamp()),
    }
    return jwt.encode(payload, _DEFAULT_DEV_SECRET, algorithm=JWT_ALGORITHM)


def verify_refresh_token(token: str) -> Dict[str, Any]:
    decoded = _decode_token(token)
    if decoded.get("type") != "refresh":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")
    return decoded


# ----------------- BACKEND USER STORE, HASHING & LOCKOUT -----------------

def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt_hex = salt or uuid.uuid4().hex
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_hex.encode("utf-8"), 100_000)
    return f"pbkdf2_sha256${salt_hex}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        alg, salt_hex, expected_hex = stored.split("$", 2)
        if alg != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_hex.encode("utf-8"), 100_000)
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


MAX_FAILED_LOGINS = 5
LOCKOUT_SECONDS = 300
_FAILED_LOGINS: Dict[str, List[float]] = defaultdict(list)
_LOCKED_UNTIL: Dict[str, float] = {}

USER_STORE: Dict[str, Dict[str, Any]] = {
    "crew-amb-01": {
        "user_id": "crew-amb-01",
        "display_name": "Rescue Crew AMB-01",
        "roles": ["field_crew"],
        "unit_id": "AMB-01",
        "status": "active",
        "is_demo": True,
        "password_hash": hash_password("crew108", "demo-salt-crew"),
    },
    "disp-ems-01": {
        "user_id": "disp-ems-01",
        "display_name": "EMS Dispatcher",
        "roles": ["dispatcher"],
        "unit_id": None,
        "status": "active",
        "is_demo": True,
        "password_hash": hash_password("disp112", "demo-salt-disp"),
    },
    "cmd-ndrf-01": {
        "user_id": "cmd-ndrf-01",
        "display_name": "NDRF Tactical Lead",
        "roles": ["commander", "dispatcher"],
        "unit_id": None,
        "status": "active",
        "is_demo": True,
        "password_hash": hash_password("cmd1078", "demo-salt-cmd"),
    },
    "admin-sys-01": {
        "user_id": "admin-sys-01",
        "display_name": "System Administrator",
        "roles": ["admin", "commander"],
        "unit_id": None,
        "status": "active",
        "is_demo": True,
        "password_hash": hash_password("admin123", "demo-salt-adm"),
    },
}


def authenticate_user(
    user_id: str,
    password: str,
    requested_role: Optional[str] = None,
    live_mode: bool = False,
) -> Dict[str, Any]:
    now_mono = time.monotonic()
    locked_at = _LOCKED_UNTIL.get(user_id, 0.0)
    if locked_at > now_mono:
        wait_s = int(locked_at - now_mono)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Account temporarily locked due to failed logins. Retry in {wait_s}s.",
        )

    rec = USER_STORE.get(user_id)
    if not rec or rec.get("status") != "active":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials or disabled account")

    if live_mode and rec.get("is_demo", False):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Demo accounts are disabled in LIVE mode")

    if not password or not verify_password(password, rec["password_hash"]):
        attempts = [t for t in _FAILED_LOGINS[user_id] if now_mono - t < LOCKOUT_SECONDS]
        attempts.append(now_mono)
        _FAILED_LOGINS[user_id] = attempts
        if len(attempts) >= MAX_FAILED_LOGINS:
            _LOCKED_UNTIL[user_id] = now_mono + LOCKOUT_SECONDS
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    _FAILED_LOGINS.pop(user_id, None)
    _LOCKED_UNTIL.pop(user_id, None)

    allowed_roles = [normalize_role(r) for r in rec.get("roles", ["citizen"])]
    chosen_role = normalize_role(requested_role) if requested_role else allowed_roles[0]
    if chosen_role not in allowed_roles:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"User '{user_id}' is not assigned role '{chosen_role}'. Allowed: {allowed_roles}",
        )
    return {
        "user_id": rec["user_id"],
        "display_name": rec["display_name"],
        "role": chosen_role,
        "roles": allowed_roles,
        "unit_id": rec.get("unit_id"),
        "organization_id": rec.get("organization_id"),
        "jurisdiction_id": rec.get("jurisdiction_id"),
        "facility_id": rec.get("facility_id"),
        "is_demo": bool(rec.get("is_demo", False)),
    }


# ----------------- HASH-CHAINED APPEND-ONLY AUDIT LOG -----------------

_AUDIT_CHAIN: List[Dict[str, Any]] = []


def append_chained_audit(
    actor_id: str,
    actor_role: str,
    action: str,
    target_type: str = "",
    target_id: str = "",
    result: str = "success",
    data_mode: str = "hybrid",
    before_summary: Optional[str] = None,
    after_summary: Optional[str] = None,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    prev_hash = _AUDIT_CHAIN[-1]["entry_hash"] if _AUDIT_CHAIN else "GENESIS"
    ts = datetime.now(timezone.utc).isoformat()
    entry_id = f"AUD-{len(_AUDIT_CHAIN) + 1:06d}"
    body = {
        "id": entry_id,
        "timestamp_utc": ts,
        "actor_id": actor_id,
        "actor_role": actor_role,
        "action": action,
        "target_type": target_type,
        "target_id": target_id,
        "before_summary": before_summary,
        "after_summary": after_summary,
        "result": result,
        "ip_address": ip_address,
        "user_agent": user_agent,
        "data_mode": data_mode,
        "details": details or {},
        "prev_hash": prev_hash,
    }
    canonical = json.dumps(body, sort_keys=True, default=str)
    body["entry_hash"] = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    _AUDIT_CHAIN.append(body)
    return body


def get_chained_audit_logs(limit: int = 100, actor_id: Optional[str] = None, action: Optional[str] = None) -> List[Dict[str, Any]]:
    items = list(reversed(_AUDIT_CHAIN))
    if actor_id:
        items = [x for x in items if x["actor_id"] == actor_id]
    if action:
        items = [x for x in items if action in x["action"]]
    return items[:limit]


def verify_audit_chain() -> Dict[str, Any]:
    prev = "GENESIS"
    for idx, item in enumerate(_AUDIT_CHAIN):
        if item.get("prev_hash") != prev:
            return {"valid": False, "broken_index": idx, "entry_id": item.get("id")}
        check_copy = {k: v for k, v in item.items() if k != "entry_hash"}
        expected = hashlib.sha256(json.dumps(check_copy, sort_keys=True, default=str).encode("utf-8")).hexdigest()
        if item.get("entry_hash") != expected:
            return {"valid": False, "broken_index": idx, "entry_id": item.get("id")}
        prev = item["entry_hash"]
    return {"valid": True, "length": len(_AUDIT_CHAIN), "head_hash": prev}


REVOKED_JTIS: Set[str] = set()


def _revocation_db_path() -> Path:
    custom = os.getenv("RAKSHAPATH_DB_PATH")
    if custom:
        p = Path(custom).expanduser().resolve()
    else:
        data_dir = os.getenv("RAKSHAPATH_DATA_DIR")
        p = (Path(data_dir).expanduser().resolve() / "raksh_path.db") if data_dir else DB_PATH
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def _revocation_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(_revocation_db_path()), timeout=15.0)
    conn.execute("PRAGMA busy_timeout=15000;")
    return conn


def _ensure_revoked_tokens_table(conn: sqlite3.Connection) -> None:
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS revoked_tokens (
            jti TEXT PRIMARY KEY,
            expires_at INTEGER NOT NULL
        )
        """
    )


def prune_expired_revocations(now_ts: Optional[int] = None) -> int:
    cutoff = int(time.time()) if now_ts is None else int(now_ts)
    conn = _revocation_conn()
    try:
        _ensure_revoked_tokens_table(conn)
        cur = conn.execute("DELETE FROM revoked_tokens WHERE expires_at <= ?", (cutoff,))
        conn.commit()
        return cur.rowcount or 0
    finally:
        conn.close()


def revoke_token_jti(jti: Optional[str], expires_at: Optional[int] = None) -> None:
    if not jti:
        return
    now_ts = int(time.time())
    exp_ts = int(expires_at) if expires_at is not None else (now_ts + 24 * 3600)
    REVOKED_JTIS.add(jti)
    conn = _revocation_conn()
    try:
        _ensure_revoked_tokens_table(conn)
        conn.execute("DELETE FROM revoked_tokens WHERE expires_at <= ?", (now_ts,))
        conn.execute(
            "INSERT OR REPLACE INTO revoked_tokens (jti, expires_at) VALUES (?, ?)",
            (jti, exp_ts),
        )
        conn.commit()
    finally:
        conn.close()


def is_jti_revoked(jti: str) -> bool:
    if not jti:
        return False
    if jti in REVOKED_JTIS:
        return True
    now_ts = int(time.time())
    db_path = _revocation_db_path()
    if not db_path.exists():
        return False
    conn = _revocation_conn()
    try:
        row = conn.execute(
            "SELECT 1 FROM revoked_tokens WHERE jti = ? AND expires_at > ?",
            (jti, now_ts),
        ).fetchone()
        return row is not None
    except sqlite3.OperationalError:
        return False
    finally:
        conn.close()


def verify_access_token(token: str) -> Dict[str, Any]:
    claims = _decode_token(token)
    if not claims.get("jti") or claims.get("type") == "refresh" or not claims.get("exp"):
        raise HTTPException(401, "Access token required")
    return claims


def _decode_token(token: str) -> Dict[str, Any]:
    try:
        decoded = jwt.decode(token, _DEFAULT_DEV_SECRET, algorithms=[JWT_ALGORITHM])
        jti = decoded.get("jti")
        if jti and is_jti_revoked(jti):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication session has been revoked",
            )
        decoded["role"] = normalize_role(decoded.get("role"))
        return decoded
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token expired",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
        )


def require_organization_access(user: Dict[str, Any], target_org_id: str) -> None:
    if user.get("role") == "admin":
        return
    user_org = user.get("organization_id")
    if not user_org or user_org != target_org_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-organization access denied",
        )


def require_jurisdiction_access(user: Dict[str, Any], target_region_id: str) -> None:
    if user.get("role") in ("admin", "gov_admin", "commander"):
        return
    jur = user.get("jurisdiction_id")
    if jur and jur != target_region_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access restricted to jurisdiction '{jur}'",
        )


def _extract_bearer(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


async def get_optional_user(
    authorization: Optional[str] = Header(default=None),
    x_raksha_role: Optional[str] = Header(default=None),
    x_raksha_user: Optional[str] = Header(default=None),
) -> Optional[Dict[str, Any]]:
    """
    Returns authenticated user payload if Bearer token is present.
    Never accepts spoofed headers alone unless explicitly in test/legacy unauthenticated context,
    in which case caller sees `authenticated: False`.
    """
    token = _extract_bearer(authorization)
    if token:
        claims = verify_access_token(token)
        claims["authenticated"] = True
        return claims
    return None


async def get_current_user(
    authorization: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    token = _extract_bearer(authorization)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer authentication token",
        )
    claims = verify_access_token(token)
    claims["authenticated"] = True
    return claims


def require_roles(*allowed_roles: str):
    allowed = {normalize_role(r) for r in allowed_roles}

    async def _dependency(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
        if user.get("role") not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user.get('role')}' lacks permission. Required: {sorted(allowed)}",
            )
        return user

    return _dependency


def require_permission(permission: str):
    async def _dependency(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
        if not has_permission(user.get("role", "citizen"), permission):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user.get('role')}' lacks required permission '{permission}'",
            )
        return user

    return _dependency


# ----------------- SLIDING WINDOW RATE LIMITER -----------------

class SlidingWindowRateLimiter:
    def __init__(self, max_requests: int = 120, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: Dict[str, deque] = defaultdict(deque)

    def check(self, key: str, limit: Optional[int] = None) -> Tuple[bool, int]:
        now = time.monotonic()
        cap = limit or self.max_requests
        bucket = self._buckets[key]
        cutoff = now - self.window_seconds
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= cap:
            return False, 0
        bucket.append(now)
        return True, cap - len(bucket)


rate_limiter = SlidingWindowRateLimiter(max_requests=240, window_seconds=60)


def enforce_rate_limit(request: Request, scope: str = "default", limit: int = 60) -> None:
    client_ip = request.client.host if request.client else "unknown"
    key = f"{scope}:{client_ip}"
    allowed, _ = rate_limiter.check(key, limit=limit)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded for {scope}. Please retry shortly.",
        )


# ----------------- SECURE FILE UPLOADS -----------------

_SAFE_FILENAME_RE = re.compile(r"[^a-zA-Z0-9_.-]")


def _sniff_magic_bytes(data: bytes, ext: str) -> bool:
    if len(data) < 4:
        return False
    if ext in {".jpg", ".jpeg"}:
        return data[:3] == b"\xff\xd8\xff"
    if ext == ".png":
        return data[:8] == b"\x89PNG\r\n\x1a\n"
    if ext == ".webp":
        return data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if ext == ".ogg":
        return data[:4] == b"OggS"
    if ext == ".wav":
        return data[:4] == b"RIFF" and data[8:12] == b"WAVE"
    if ext == ".webm":
        return data[:4] == b"\x1a\x45\xdf\xa3"
    if ext in {".mp3", ".m4a"}:
        return True  # MP3/M4A headers vary (ID3, frame sync, ftyp)
    return False


async def validate_and_save_upload(
    upload: UploadFile,
    kind: str = "photo",
) -> str:
    """
    Validates extension, file size, and magic bytes before saving inside UPLOAD_DIR.
    Returns relative path from DATA_DIR (e.g. 'uploads/photo_xxx.jpg').
    """
    orig_name = upload.filename or f"{kind}.bin"
    ext = Path(orig_name).suffix.lower()
    allowed_exts = ALLOWED_IMAGE_EXTS if kind == "photo" else ALLOWED_AUDIO_EXTS
    if ext not in allowed_exts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported {kind} extension '{ext}'. Allowed: {sorted(allowed_exts)}",
        )

    content = await upload.read()
    if not content:
        raise HTTPException(status_code=400, detail=f"Uploaded {kind} file is empty")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Uploaded {kind} exceeds {MAX_UPLOAD_BYTES // (1024 * 1024)} MB limit",
        )
    if not _sniff_magic_bytes(content, ext):
        raise HTTPException(
            status_code=400,
            detail=f"Uploaded {kind} failed binary signature validation for {ext}",
        )

    safe_stem = _SAFE_FILENAME_RE.sub("_", Path(orig_name).stem)[:32] or kind
    dest_name = f"{kind}_{uuid.uuid4().hex[:10]}_{safe_stem}{ext}"
    dest_path = (UPLOAD_DIR / dest_name).resolve()
    if UPLOAD_DIR.resolve() not in dest_path.parents:
        raise HTTPException(status_code=400, detail="Invalid upload path")

    dest_path.write_bytes(content)
    return f"uploads/{dest_name}"


from raksh_path.staging_fixtures import staging_accounts

USER_STORE.update(staging_accounts(ROLES, hash_password))

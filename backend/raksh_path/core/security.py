"""
Security, Role-Based Access Control (RBAC), Rate Limiting, Secure Uploads,
and Audit Logging for RakshaPath 3.0.
"""
import os
import re
import time
import uuid
import json
import logging
from pathlib import Path
from datetime import datetime, timedelta, timezone
from collections import defaultdict, deque
from typing import Dict, Any, List, Optional, Tuple, Set

import jwt
from fastapi import Depends, HTTPException, Header, Request, UploadFile, status

from raksh_path.config import DATA_DIR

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

# Canonical 5 roles required by Module 13
ROLES = ("citizen", "field_crew", "dispatcher", "commander", "admin")

# Map legacy UI role display labels to canonical RBAC roles
ROLE_ALIAS_MAP: Dict[str, str] = {
    "citizen": "citizen",
    "civilian evacuee": "citizen",
    "public citizen": "citizen",
    "field_crew": "field_crew",
    "fleet ambulance driver": "field_crew",
    "rescue crew": "field_crew",
    "dispatcher": "dispatcher",
    "ems trauma dispatcher": "dispatcher",
    "civil defense coordinator": "dispatcher",
    "commander": "commander",
    "ndrf tactical lead": "commander",
    "sdrf disaster commander": "commander",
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
    ttl_hours: int = TOKEN_TTL_HOURS,
) -> Tuple[str, Dict[str, Any]]:
    canonical_role = normalize_role(role)
    now = datetime.now(timezone.utc)
    exp = now + timedelta(hours=ttl_hours)
    payload = {
        "sub": user_id,
        "role": canonical_role,
        "display_name": display_name or user_id,
        "unit_id": unit_id,
        "permissions": get_permissions_for_role(canonical_role),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    token = jwt.encode(payload, _DEFAULT_DEV_SECRET, algorithm=JWT_ALGORITHM)
    return token, payload


def verify_access_token(token: str) -> Dict[str, Any]:
    try:
        decoded = jwt.decode(token, _DEFAULT_DEV_SECRET, algorithms=[JWT_ALGORITHM])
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

"""
Real-Time WebSocket Connection Manager for RakshaPath 3.0 (Module 2).
Supports token authentication, role-based event permissions, heartbeat tracking,
event timestamps, and duplicate-safe event IDs.
"""
import asyncio
import uuid
import logging
from datetime import datetime, timezone
from dataclasses import dataclass, field
from typing import Dict, Any, List, Optional, Set
from fastapi import WebSocket

from raksh_path.core.security import normalize_role, verify_access_token

logger = logging.getLogger("raksh_path.ws")

# Event-level RBAC matrix: which roles are allowed to receive each event stream
EVENT_ROLE_MATRIX: Dict[str, Set[str]] = {
    "system.connected": {"citizen", "field_crew", "dispatcher", "commander", "admin"},
    "system.pong": {"citizen", "field_crew", "dispatcher", "commander", "admin"},
    "mode.changed": {"citizen", "field_crew", "dispatcher", "commander", "admin"},
    "incident.created": {"field_crew", "dispatcher", "commander", "admin"},
    "incident.claimed": {"dispatcher", "commander", "admin"},
    "incident.released": {"dispatcher", "commander", "admin"},
    "incident.priority_updated": {"field_crew", "dispatcher", "commander", "admin"},
    "incident.resolved": {"field_crew", "dispatcher", "commander", "admin"},
    "citizen.report": {"dispatcher", "commander", "admin"},
    "sos.created": {"dispatcher", "commander", "admin"},
    "road.closed": {"citizen", "field_crew", "dispatcher", "commander", "admin"},
    "flood.prediction_updated": {"citizen", "field_crew", "dispatcher", "commander", "admin"},
    "crew.location_updated": {"field_crew", "dispatcher", "commander", "admin"},
    "dispatch.assigned": {"field_crew", "dispatcher", "commander", "admin"},
    "dispatch.reoptimized": {"field_crew", "dispatcher", "commander", "admin"},
    "dispatch.proposal_created": {"dispatcher", "commander", "admin"},
    "dispatch.proposal_decided": {"field_crew", "dispatcher", "commander", "admin"},
    "route.reliability_changed": {"field_crew", "dispatcher", "commander", "admin"},
    "route.recalculation_alert": {"field_crew", "dispatcher", "commander", "admin"},
    "shelter.capacity_updated": {"citizen", "field_crew", "dispatcher", "commander", "admin"},
    "alert.created": {"citizen", "field_crew", "dispatcher", "commander", "admin"},
    "sensor.observation": {"field_crew", "dispatcher", "commander", "admin"},
    "report.submitted": {"field_crew", "dispatcher", "commander", "admin"},
    "report.verified": {"citizen", "field_crew", "dispatcher", "commander", "admin"},
    "dispatcher.presence": {"dispatcher", "commander", "admin"},
}


@dataclass
class WSConnection:
    connection_id: str
    websocket: WebSocket
    user_id: str
    role: str
    display_name: str
    region_id: Optional[str] = None
    authenticated: bool = False
    connected_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    last_heartbeat_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class WebSocketManager:
    def __init__(self):
        self._connections: Dict[str, WSConnection] = {}
        self._recent_events: List[Dict[str, Any]] = []
        self._seen_event_ids: Set[str] = set()
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    def authenticate_handshake(self, token: Optional[str]) -> Dict[str, Any]:
        """
        Validates token when provided. Unauthenticated connections are restricted
        strictly to public 'citizen' safety feed events (no private incidents/GPS).
        """
        if not token:
            return {
                "sub": f"public-{uuid.uuid4().hex[:6]}",
                "role": "citizen",
                "display_name": "Public Citizen Observer",
                "authenticated": False,
            }
        claims = verify_access_token(token)
        claims["authenticated"] = True
        return claims

    async def connect(
        self,
        websocket: WebSocket,
        token: Optional[str] = None,
        region_id: Optional[str] = None,
    ) -> WSConnection:
        self._loop = asyncio.get_running_loop()
        claims = self.authenticate_handshake(token)
        await websocket.accept()
        conn_id = f"WS-{uuid.uuid4().hex[:8].upper()}"
        conn = WSConnection(
            connection_id=conn_id,
            websocket=websocket,
            user_id=claims["sub"],
            role=normalize_role(claims.get("role")),
            display_name=claims.get("display_name", claims["sub"]),
            region_id=region_id,
            authenticated=bool(claims.get("authenticated", False)),
        )
        self._connections[conn_id] = conn
        logger.info("WebSocket connected: %s (%s / %s)", conn_id, conn.user_id, conn.role)

        # Send welcome envelope directly to this socket
        welcome = self._build_event(
            event_type="system.connected",
            payload={
                "connection_id": conn_id,
                "user_id": conn.user_id,
                "role": conn.role,
                "authenticated": conn.authenticated,
                "active_dispatchers": self.get_online_dispatchers(),
            },
            region_id=region_id,
        )
        await websocket.send_json(welcome)

        # Notify command center dispatchers of presence change
        if conn.role in ("dispatcher", "commander", "admin"):
            await self.broadcast(
                event_type="dispatcher.presence",
                payload={"active_dispatchers": self.get_online_dispatchers()},
                region_id=region_id,
            )
        return conn

    def disconnect(self, connection_id: str) -> None:
        conn = self._connections.pop(connection_id, None)
        if conn:
            logger.info("WebSocket disconnected: %s (%s)", connection_id, conn.user_id)

    def record_heartbeat(self, connection_id: str) -> Optional[Dict[str, Any]]:
        conn = self._connections.get(connection_id)
        if not conn:
            return None
        conn.last_heartbeat_at = datetime.now(timezone.utc).isoformat()
        return self._build_event(
            event_type="system.pong",
            payload={"connection_id": connection_id, "server_time": conn.last_heartbeat_at},
            region_id=conn.region_id,
        )

    def get_online_dispatchers(self) -> List[Dict[str, Any]]:
        seen: Dict[str, Dict[str, Any]] = {}
        for c in self._connections.values():
            if c.role in ("dispatcher", "commander", "admin"):
                seen[c.user_id] = {
                    "user_id": c.user_id,
                    "role": c.role,
                    "display_name": c.display_name,
                    "region_id": c.region_id,
                    "connected_at": c.connected_at,
                }
        return list(seen.values())

    def get_status(self) -> Dict[str, Any]:
        return {
            "active_connections": len(self._connections),
            "online_dispatchers": self.get_online_dispatchers(),
            "recent_events_count": len(self._recent_events),
            "last_event_at": self._recent_events[0]["timestamp"] if self._recent_events else None,
        }

    def _build_event(
        self,
        event_type: str,
        payload: Dict[str, Any],
        region_id: Optional[str] = None,
        data_origin: str = "live",
        event_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        return {
            "event_id": event_id or f"EVT-{uuid.uuid4().hex[:12].upper()}",
            "event_type": event_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "region_id": region_id,
            "data_origin": data_origin,
            "payload": payload,
        }

    def _is_role_allowed(self, role: str, event_type: str) -> bool:
        allowed = EVENT_ROLE_MATRIX.get(event_type, {"dispatcher", "commander", "admin"})
        return role in allowed

    async def broadcast(
        self,
        event_type: str,
        payload: Dict[str, Any],
        region_id: Optional[str] = None,
        data_origin: str = "live",
        event_id: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        if event_id and event_id in self._seen_event_ids:
            return None

        event = self._build_event(
            event_type=event_type,
            payload=payload,
            region_id=region_id,
            data_origin=data_origin,
            event_id=event_id,
        )
        self._seen_event_ids.add(event["event_id"])
        if len(self._seen_event_ids) > 2000:
            # Trim memory safely
            self._seen_event_ids = set(list(self._seen_event_ids)[-1000:])

        self._recent_events.insert(0, event)
        self._recent_events = self._recent_events[:100]

        stale_ids: List[str] = []
        for conn_id, conn in list(self._connections.items()):
            if not self._is_role_allowed(conn.role, event_type):
                continue
            if region_id and conn.region_id and conn.region_id != region_id and event_type not in ("mode.changed", "alert.created"):
                continue
            try:
                await conn.websocket.send_json(event)
            except Exception:
                stale_ids.append(conn_id)

        for cid in stale_ids:
            self.disconnect(cid)

        return event

    def broadcast_sync(
        self,
        event_type: str,
        payload: Dict[str, Any],
        region_id: Optional[str] = None,
        data_origin: str = "live",
        event_id: Optional[str] = None,
    ) -> None:
        """
        Thread-safe fire-and-forget helper usable from both async loop and sync FastAPI threadpool endpoints.
        """
        coro = self.broadcast(
            event_type=event_type,
            payload=payload,
            region_id=region_id,
            data_origin=data_origin,
            event_id=event_id,
        )
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(coro)
            return
        except RuntimeError:
            pass

        if self._loop is not None and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(coro, self._loop)
            return

        # Close unused coroutine cleanly and record event for non-loop unit tests
        coro.close()
        event = self._build_event(
            event_type=event_type,
            payload=payload,
            region_id=region_id,
            data_origin=data_origin,
            event_id=event_id,
        )
        self._recent_events.insert(0, event)
        self._recent_events = self._recent_events[:100]


ws_manager = WebSocketManager()

"""Single-worker staging only. No connection to the operational event bus."""
import asyncio
import json
import os
import time
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, WebSocketDisconnect
from fastapi.responses import JSONResponse

from raksh_path.core.security import ROLES, verify_access_token

READS = {
    "/fleet": {"fleet_manager", "company_admin", "safety_officer"},
    "/incidents": {"dispatcher", "district_officer", "commander", "gov_admin"},
    "/hospitals": {"hospital_admin", "hospital_operator", "ambulance_dispatcher"},
}
_peers = {}


def scope(token, region):
    user = verify_access_token(token)
    role = user["role"]
    if (not region or user.get("jurisdiction_id") != region or user.get("is_demo")
            or role not in ROLES or role not in user.get("roles", []) or not user.get("sub")):
        raise ValueError
    return user["sub"], user.get("organization_id"), user.get("facility_id"), role, region


async def socket(ws, region, origins):
    if ws.headers.get("origin") not in origins or "token" in ws.query_params:
        return await ws.close(code=1008)
    await ws.accept()
    try:
        first = await asyncio.wait_for(ws.receive_json(), 5)
        token = first["token"]
        key = scope(token, region)
        _peers[ws] = (key, token)
        await ws.send_json({"type": "ready", "data_origin": "staging"})
        while True:
            msg = await asyncio.wait_for(ws.receive_json(), 50)
            if scope(token, region) != key:
                raise ValueError
            if msg == {"type": "ping"}:
                await ws.send_json({"type": "pong"})
            elif msg == {"type": "sync"}:
                event = {"event_type": "staging.sync", "event_id": uuid4().hex,
                         "region_id": region, "data_origin": "staging"}
                for peer, (other, credential) in list(_peers.items()):
                    if other != key:
                        continue
                    try:
                        if scope(credential, region) == key:
                            await asyncio.wait_for(peer.send_json(event), 2)
                    except (HTTPException, RuntimeError, OSError, WebSocketDisconnect, TimeoutError):
                        _peers.pop(peer, None)
            else:
                raise ValueError
    except WebSocketDisconnect:
        pass
    except TimeoutError:
        await ws.close(code=1001)
    except (HTTPException, KeyError, ValueError, TypeError):
        await ws.close(code=1008)
    finally:
        _peers.pop(ws, None)


def read_snapshot(request, path):
    if request.method != "GET":
        return JSONResponse({"detail": "Read only"}, 403)
    try:
        header = request.headers.get("authorization", "")
        if not header.lower().startswith("bearer "):
            raise HTTPException(401)
        user = verify_access_token(header[7:])
    except HTTPException:
        return JSONResponse({"detail": "Authentication required"}, 401)
    region = user.get("jurisdiction_id")
    org = user.get("organization_id")
    if (not org or not region or user.get("is_demo") or user["role"] not in READS[path]
            or request.query_params.get("facility_id", user.get("facility_id")) != user.get("facility_id")
            or request.query_params.get("region_id", region) != region
            or request.query_params.get("organization_id", org) != org):
        return JSONResponse({"detail": "Outside account scope"}, 403)
    name = path[1:]
    try:
        source = Path(os.environ["RAKSHAPATH_DATA_DIR"]) / "staging-reads.json"
        snapshot = json.loads(source.read_text(encoding="utf8"))
        if snapshot["data_origin"] != "staging":
            raise ValueError
        if not 0 <= time.time() - snapshot["timestamp"] <= 300:
            return JSONResponse({"data_origin": "stale"}, 503)
        rows = snapshot[name]
        if not isinstance(rows, list):
            raise ValueError
        records = [r for r in rows if r["organization_id"] == org and r["region_id"] == region
                   and r.get("facility_id") == user.get("facility_id")]
        return JSONResponse({"success": True, "data_origin": "staging", "timestamp": snapshot["timestamp"], name: records},
                            headers={"Cache-Control": "no-store"})
    except (OSError, KeyError, ValueError, TypeError):
        return JSONResponse({"data_origin": "unavailable"}, 503)


async def broadcast_scoped(event_type: str, organization_id: str, region_id: str, facility_id, payload: dict):
    """Push operational updates only to matching org/region (and facility when scoped) peers."""
    event = {
        "event_type": event_type,
        "event_id": uuid4().hex,
        "region_id": region_id,
        "organization_id": organization_id,
        "data_origin": "operator_entered",
        "payload": payload,
    }
    for peer, (key, credential) in list(_peers.items()):
        _sub, peer_org, peer_fac, _role, peer_reg = key
        if peer_org != organization_id or peer_reg != region_id:
            continue
        if facility_id and peer_fac and peer_fac != facility_id and _role not in ("district_officer", "commander", "gov_admin", "admin"):
            continue
        try:
            if scope(credential, region_id) == key:
                await asyncio.wait_for(peer.send_json(event), 2)
        except (HTTPException, RuntimeError, OSError, WebSocketDisconnect, TimeoutError):
            _peers.pop(peer, None)

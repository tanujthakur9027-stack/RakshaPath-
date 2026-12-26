"""Explicit synthetic staging snapshots. No operational input or database access."""
import argparse
import json
import os
from pathlib import Path
import time
from uuid import uuid4


def enabled():
    return (os.getenv("RAKSHAPATH_ENV") == "staging"
            and os.getenv("RAKSHAPATH_TEST_FIXTURES") == "synthetic"
            and bool(os.getenv("RAKSHAPATH_DATA_DIR")))


def scopes():
    for org in ("alpha", "beta"):
        for region, facility in (("north", "one"), ("north", "two"), ("south", "one")):
            yield dict(organization_id=org, jurisdiction_id=region, facility_id=facility)


def staging_accounts(roles, hash_password):
    password = os.getenv("RAKSHAPATH_FIXTURE_PASSWORD", "")
    if not enabled() or len(password) < 24:
        return {}
    hashed = hash_password(password)
    users = {}
    for scope in scopes():
        for role in roles:
            uid = "-".join(("test", *scope.values(), role))
            assigned = [role] if role == "citizen" else [role, "citizen"]
            users[uid] = dict(scope, user_id=uid, display_name=uid, roles=assigned,
                              status="active", password_hash=hashed, is_demo=False)
    return users


def refresh():
    if not enabled():
        raise RuntimeError("Explicit staging fixture environment required")
    target = Path(os.environ["RAKSHAPATH_DATA_DIR"]) / "staging-reads.json"
    generator = "synthetic-v1"
    if target.exists() and json.loads(target.read_text()).get("generator") != generator:
        raise RuntimeError("Refusing to overwrite unmanaged data")
    snapshot = dict(generator=generator, data_origin="staging", timestamp=int(time.time()))
    for name in ("fleet", "incidents", "hospitals"):
        snapshot[name] = [
            dict(organization_id=s["organization_id"], region_id=s["jurisdiction_id"],
                 facility_id=s["facility_id"], label="-".join((name, *s.values())))
            for s in scopes()
        ]
    tmp = target.with_suffix("." + uuid4().hex)
    tmp.write_text(json.dumps(snapshot), encoding="utf8")
    tmp.replace(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["refresh"])
    parser.parse_args()
    refresh()

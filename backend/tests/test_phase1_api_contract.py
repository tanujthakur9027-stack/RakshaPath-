"""Deployment-critical public API contract tests for Phase 1 stabilization."""
from fastapi.testclient import TestClient

from raksh_path.api.app import app


client = TestClient(app)

CRITICAL_PATHS = (
    "/api/v1/travel-modes",
    "/api/v1/mountain/trails",
    "/api/v1/coastal/evacuation",
    "/api/v1/sources/health",
)


def test_critical_paths_are_published_in_openapi():
    published_paths = client.get("/openapi.json").json()["paths"]
    for path in CRITICAL_PATHS:
        assert path in published_paths


def test_critical_public_endpoints_return_expected_contracts():
    responses = {path: client.get(path) for path in CRITICAL_PATHS}
    for path, response in responses.items():
        assert response.status_code == 200, f"{path}: {response.text}"

    assert {"modes", "context"} <= responses[CRITICAL_PATHS[0]].json().keys()
    assert {"corridors", "trails"} <= responses[CRITICAL_PATHS[1]].json().keys()
    assert {"coastal_zones", "guidance"} <= responses[CRITICAL_PATHS[2]].json().keys()
    assert {"environment", "operating_mode", "sources"} <= responses[CRITICAL_PATHS[3]].json().keys()


def test_operational_status_exposes_deployment_identity():
    response = client.get("/ops/status")
    assert response.status_code == 200
    assert {"version", "environment", "build_sha"} <= response.json().keys()

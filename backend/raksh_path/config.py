import os
import yaml
from pathlib import Path
from typing import Dict, Any, List

BASE_DIR = Path(__file__).resolve().parent.parent
CONFIG_DIR = BASE_DIR / "config"
APP_ENV = os.getenv("RAKSHAPATH_ENV", "development").strip().lower()
DATA_DIR = Path(os.getenv("RAKSHAPATH_DATA_DIR", str(BASE_DIR / "data"))).expanduser().resolve()

DATA_DIR.mkdir(parents=True, exist_ok=True)

def load_yaml(file_path: Path) -> Dict[str, Any]:
    if not file_path.exists():
        return {}
    with open(file_path, "r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}

REGIONS_CONFIG = load_yaml(CONFIG_DIR / "regions.yaml")
VEHICLES_CONFIG = load_yaml(CONFIG_DIR / "vehicle_profiles.yaml")
ROUTING_CONFIG = load_yaml(CONFIG_DIR / "routing_weights.yaml")
SCENARIOS_CONFIG = load_yaml(CONFIG_DIR / "scenarios.yaml")

DEFAULT_REGION_ID = REGIONS_CONFIG.get("default_region", "prayagraj")
DEFAULT_SCENARIO_ID = "heavy_monsoon"
DB_PATH = Path(os.getenv("RAKSHAPATH_DB_PATH", str(DATA_DIR / "raksh_path.db"))).expanduser().resolve()
MODEL_PATH = Path(os.getenv("RAKSHAPATH_MODEL_PATH", str(DATA_DIR / "flood_lightgbm_model.pkl"))).expanduser().resolve()
BUILD_SHA = (
    os.getenv("RAILWAY_GIT_COMMIT_SHA")
    or os.getenv("GIT_COMMIT_SHA")
    or os.getenv("SOURCE_COMMIT")
    or "local"
)


def _cors_origins() -> List[str]:
    raw = os.getenv("RAKSHAPATH_CORS_ORIGINS", "")
    if raw.strip():
        return [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]
    return ["http://localhost:5173", "http://127.0.0.1:5173"]


CORS_ORIGINS = _cors_origins()


def validate_runtime_config() -> None:
    """Fail closed when a deployed process would start with unsafe or ephemeral config."""
    if APP_ENV not in {"staging", "production"}:
        return

    errors = []
    if not os.getenv("RAKSHAPATH_JWT_SECRET"):
        errors.append("RAKSHAPATH_JWT_SECRET is required")
    if not (os.getenv("RAKSHAPATH_DATA_DIR") or os.getenv("RAKSHAPATH_DB_PATH")):
        errors.append("RAKSHAPATH_DATA_DIR or RAKSHAPATH_DB_PATH must point to persistent storage")
    if not os.getenv("RAKSHAPATH_CORS_ORIGINS"):
        errors.append("RAKSHAPATH_CORS_ORIGINS is required")
    if "*" in CORS_ORIGINS:
        errors.append("wildcard CORS is not allowed")
    if errors:
        raise RuntimeError(f"Invalid {APP_ENV} configuration: " + "; ".join(errors))

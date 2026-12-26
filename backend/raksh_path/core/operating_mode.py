"""
Operating Mode Manager (Simulation / Live / Hybrid) for RakshaPath 3.0.
Enforces strict isolation between synthetic simulation data and live production data.
"""
import os
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional
import logging

logger = logging.getLogger("raksh_path.mode")

VALID_MODES = ("simulation", "live", "hybrid")
VALID_ENVIRONMENTS = ("production", "staging", "development", "testing", "demonstration")


class OperatingModeManager:
    def __init__(self, initial_mode: Optional[str] = None):
        env_name = os.environ.get("RAKSHAPATH_ENV", "development").strip().lower()
        self.environment: str = env_name if env_name in VALID_ENVIRONMENTS else "development"
        default_mode = "live" if self.environment in ("production", "staging") else "hybrid"
        chosen_mode = initial_mode or os.environ.get("RAKSHAPATH_MODE", default_mode).strip().lower()
        self.mode: str = chosen_mode if chosen_mode in VALID_MODES else default_mode
        if self.environment in ("production", "staging"):
            self.mode = "live"
        self.changed_at: str = datetime.now(timezone.utc).isoformat()
        self.changed_by: str = "system_startup"
        self.synthetic_scenarios_active: bool = self.mode in ("simulation", "hybrid")
        self.mode_history: List[Dict[str, Any]] = [
            {
                "mode": self.mode,
                "environment": self.environment,
                "changed_by": self.changed_by,
                "changed_at": self.changed_at,
                "reason": "Initial startup mode",
            }
        ]

    def set_mode(self, new_mode: str, actor: str = "operator", reason: str = "") -> Dict[str, Any]:
        if new_mode not in VALID_MODES:
            raise ValueError(f"Invalid mode '{new_mode}'. Must be one of {VALID_MODES}")
        if self.environment in ("production", "staging") and new_mode != "live":
            raise ValueError("Cannot enable simulation/hybrid mode in production environment.")
        old_mode = self.mode
        self.mode = new_mode
        self.changed_at = datetime.now(timezone.utc).isoformat()
        self.changed_by = actor
        self.synthetic_scenarios_active = new_mode in ("simulation", "hybrid")
        entry = {
            "previous_mode": old_mode,
            "mode": new_mode,
            "changed_by": actor,
            "changed_at": self.changed_at,
            "reason": reason or f"Switched operating mode from {old_mode} to {new_mode}",
        }
        self.mode_history.insert(0, entry)
        self.mode_history = self.mode_history[:50]
        logger.info("Operating mode switched %s -> %s by %s", old_mode, new_mode, actor)
        return self.get_state()

    def allows_synthetic(self) -> bool:
        return self.mode in ("simulation", "hybrid")

    def requires_live_only(self) -> bool:
        return self.mode == "live"

    def filter_records_for_mode(
        self,
        records: List[Dict[str, Any]],
        origin_field: str = "data_origin",
        include_synthetic_in_hybrid: bool = True,
    ) -> List[Dict[str, Any]]:
        """
        Ensures synthetic simulation records NEVER pollute Live Mode predictions or queues,
        and in Hybrid Mode synthetic items carry an explicit `is_synthetic` flag.
        """
        out: List[Dict[str, Any]] = []
        for rec in records:
            origin = rec.get(origin_field, "live")
            is_synth = origin == "simulation" or bool(rec.get("is_synthetic", False))
            if self.mode == "live" and is_synth:
                continue
            if self.mode == "simulation" and not is_synth and origin == "live":
                # In pure simulation mode we still allow viewing operator-created test incidents,
                # unless explicitly marked live-only.
                pass
            if self.mode == "hybrid" and not include_synthetic_in_hybrid and is_synth:
                continue
            copied = dict(rec)
            copied["is_synthetic"] = is_synth
            copied["mode_badge"] = "SIMULATED" if is_synth else "LIVE"
            out.append(copied)
        return out

    def get_state(self) -> Dict[str, Any]:
        descriptions = {
            "simulation": "Controlled SimPy & synthetic monsoon/hazard scenarios for testing and training.",
            "live": "Actual external API data, verified field/citizen reports, and connected sensors only.",
            "hybrid": "Live observations paired with explicitly labelled synthetic stress-test overlays.",
        }
        return {
            "mode": self.mode,
            "environment": self.environment,
            "description": descriptions[self.mode],
            "allows_synthetic": self.allows_synthetic(),
            "live_only": self.requires_live_only(),
            "changed_at": self.changed_at,
            "changed_by": self.changed_by,
            "history": self.mode_history[:10],
        }


mode_manager = OperatingModeManager()

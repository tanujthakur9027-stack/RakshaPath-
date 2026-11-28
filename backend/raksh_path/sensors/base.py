"""
Modular Data Source Adapter Base Classes for RakshaPath 3.0 (Module 1).
Allows adding external meteorological, hydrological, satellite, and IoT sources cleanly.
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional


@dataclass
class AdapterFetchResult:
    source_id: str
    source_name: str
    category: str  # weather, river_gauge, warning, satellite, flood_hub, iot
    status: str    # connected, degraded, unavailable, not_configured
    source_timestamp: Optional[str] = None
    last_sync_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    observations: List[Dict[str, Any]] = field(default_factory=list)
    error: Optional[str] = None
    requires_credentials: bool = False
    is_live_verified: bool = False

    def to_dict(self) -> Dict[str, Any]:
        return {
            "source_id": self.source_id,
            "source_name": self.source_name,
            "category": self.category,
            "status": self.status,
            "source_timestamp": self.source_timestamp,
            "last_sync_at": self.last_sync_at,
            "observations_count": len(self.observations),
            "observations": self.observations,
            "error": self.error,
            "requires_credentials": self.requires_credentials,
            "is_live_verified": self.is_live_verified,
        }


class DataSourceAdapter(ABC):
    source_id: str
    source_name: str
    category: str
    poll_interval_sec: int = 300
    requires_credentials: bool = False

    def __init__(self):
        self.last_result: Optional[AdapterFetchResult] = None

    @abstractmethod
    async def fetch(self, region_id: str, lat: float, lon: float) -> AdapterFetchResult:
        """Fetch latest observations for a region/coordinate."""

    def get_health(self) -> Dict[str, Any]:
        if self.last_result is None:
            return {
                "source_id": self.source_id,
                "source_name": self.source_name,
                "category": self.category,
                "poll_interval_sec": self.poll_interval_sec,
                "status": "not_polled",
                "source_timestamp": None,
                "last_sync_at": None,
                "requires_credentials": self.requires_credentials,
                "is_live_verified": False,
                "error": None,
            }
        d = self.last_result.to_dict()
        d["poll_interval_sec"] = self.poll_interval_sec
        return d

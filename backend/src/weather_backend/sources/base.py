"""What every data source looks like to the rest of the backend.

Each source splits into two halves:
- ``fetch``: the network call (thin, hard to test offline)
- a module-level ``parse_*`` function: JSON in, WeatherRecords out (pure, tested
  against saved real responses in tests/fixtures)
"""

from abc import ABC, abstractmethod
from datetime import UTC, datetime

import httpx

from ..config import Settings
from ..models import Kind, Location, WeatherRecord, Window


class SourceUnavailable(Exception):
    """The source can't serve this place (outside its coverage) or isn't configured."""


class Source(ABC):
    id: str
    name: str
    kind: Kind
    license: str
    attribution: str
    homepage: str
    coverage: str = "global"
    needs_window: bool = False  # history and climate need a date range

    def available(self, settings: Settings) -> bool:
        return True

    def covers(self, location: Location) -> bool:
        return True

    @abstractmethod
    async def fetch(
        self,
        client: httpx.AsyncClient,
        location: Location,
        settings: Settings,
        window: Window | None = None,
    ) -> list[WeatherRecord]: ...

    def describe(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "kind": self.kind,
            "license": self.license,
            "attribution": self.attribution,
            "homepage": self.homepage,
            "coverage": self.coverage,
        }


def now_utc() -> datetime:
    return datetime.now(UTC).replace(microsecond=0)


def coord(value: float) -> str:
    # MET Norway and NWS reject more than 4 decimals (and caching works better with fewer)
    return f"{value:.4f}"

"""The canonical shape every source is translated into.

Units are fixed: °C, %, hPa, km/h, degrees, mm, km. Conditions are WMO 4677
present-weather codes (the scheme Open-Meteo uses), see conditions.py.
"""

from datetime import date, datetime
from enum import StrEnum

from pydantic import BaseModel, Field, field_validator


class Kind(StrEnum):
    OBSERVED = "observed"  # measured at a station
    FORECAST = "forecast"  # a prediction of the future
    REANALYSIS = "reanalysis"  # a model's best reconstruction of the past (ERA5)
    PROJECTION = "projection"  # a climate model run decades ahead


class Period(StrEnum):
    HOUR = "hour"
    DAY = "day"


# The measurable fields of a record, in the order the database stores them.
VARIABLES: tuple[str, ...] = (
    "temperature_c",
    "temperature_min_c",
    "temperature_max_c",
    "feels_like_c",
    "dew_point_c",
    "humidity_pct",
    "pressure_hpa",
    "wind_speed_kph",
    "wind_gust_kph",
    "wind_dir_deg",
    "precip_mm",
    "precip_prob_pct",
    "cloud_cover_pct",
    "visibility_km",
    "uv_index",
)


class LocationIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    country: str | None = None
    timezone: str | None = None


class Location(LocationIn):
    id: int


class WeatherRecord(BaseModel):
    source: str
    kind: Kind
    period: Period = Period.HOUR
    time: datetime  # start of the hour or day, in UTC
    model: str = ""  # a source's sub-model, e.g. a climate model; "" for its default
    issued_at: datetime | None = None

    temperature_c: float | None = None
    temperature_min_c: float | None = None
    temperature_max_c: float | None = None
    feels_like_c: float | None = None
    dew_point_c: float | None = None
    humidity_pct: float | None = None
    pressure_hpa: float | None = None
    wind_speed_kph: float | None = None
    wind_gust_kph: float | None = None
    wind_dir_deg: float | None = None
    precip_mm: float | None = None
    precip_prob_pct: float | None = None
    cloud_cover_pct: float | None = None
    visibility_km: float | None = None
    uv_index: float | None = None
    condition: int | None = None

    @field_validator("time", "issued_at")
    @classmethod
    def _utc(cls, value: datetime | None) -> datetime | None:
        if value is not None and value.tzinfo is None:
            raise ValueError("times must carry a time zone")
        return value


class BlendedRecord(WeatherRecord):
    sources: list[str]
    # max minus min across sources, per variable: a rough measure of agreement
    spread: dict[str, float] = {}


class Window(BaseModel):
    """A date range, for history and climate requests."""

    start: date
    end: date

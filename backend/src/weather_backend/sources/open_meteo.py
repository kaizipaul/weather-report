"""Open-Meteo: forecasts, the ERA5 archive back to 1940, and CMIP6 climate projections.

Free, no key, CC BY 4.0. https://open-meteo.com/en/docs
"""

from datetime import UTC, datetime

import httpx

from ..config import Settings
from ..models import Kind, Location, Period, WeatherRecord, Window
from ..units import m_to_km
from .base import Source, now_utc

HOURLY_FIELDS = {
    "temperature_2m": "temperature_c",
    "apparent_temperature": "feels_like_c",
    "dew_point_2m": "dew_point_c",
    "relative_humidity_2m": "humidity_pct",
    "pressure_msl": "pressure_hpa",
    "wind_speed_10m": "wind_speed_kph",
    "wind_gusts_10m": "wind_gust_kph",
    "wind_direction_10m": "wind_dir_deg",
    "precipitation": "precip_mm",
    "precipitation_probability": "precip_prob_pct",
    "cloud_cover": "cloud_cover_pct",
    "visibility": "visibility_km",  # metres, converted below
    "uv_index": "uv_index",
    "weather_code": "condition",
}

DAILY_FIELDS = {
    "temperature_2m_mean": "temperature_c",
    "temperature_2m_max": "temperature_max_c",
    "temperature_2m_min": "temperature_min_c",
    "precipitation_sum": "precip_mm",
    "wind_speed_10m_mean": "wind_speed_kph",
    "wind_speed_10m_max": "wind_gust_kph",
    "relative_humidity_2m_mean": "humidity_pct",
    "cloud_cover_mean": "cloud_cover_pct",
    "weather_code": "condition",
}

ARCHIVE_HOURLY = [k for k in HOURLY_FIELDS if k not in ("precipitation_probability", "visibility",
                                                         "uv_index")]
CLIMATE_DAILY = ["temperature_2m_mean", "temperature_2m_max", "temperature_2m_min",
                 "precipitation_sum", "wind_speed_10m_mean", "wind_speed_10m_max",
                 "relative_humidity_2m_mean", "cloud_cover_mean"]


def _parse_time(value: str) -> datetime:
    # requests ask for timezone=UTC, so "2025-01-01T00:00" and "2050-01-01" are UTC
    if "T" not in value:
        value += "T00:00"
    return datetime.fromisoformat(value).replace(tzinfo=UTC)


def parse_open_meteo(
    payload: dict,
    *,
    source: str,
    kind: Kind,
    issued_at: datetime | None = None,
    model: str = "",
) -> list[WeatherRecord]:
    records: list[WeatherRecord] = []
    for block, fields, period in (
        ("hourly", HOURLY_FIELDS, Period.HOUR),
        ("daily", DAILY_FIELDS, Period.DAY),
    ):
        data = payload.get(block)
        if not data or "time" not in data:
            continue
        for i, stamp in enumerate(data["time"]):
            values = {}
            for api_name, field in fields.items():
                column = data.get(api_name)
                if column is None and model:
                    # with several models asked, each field carries the model's name
                    column = data.get(f"{api_name}_{model}")
                if column is None or i >= len(column) or column[i] is None:
                    continue
                value = column[i]
                if api_name == "visibility":
                    value = m_to_km(value)
                if field == "condition":
                    value = int(value)
                values[field] = value
            if not values:
                continue
            records.append(WeatherRecord(
                source=source, kind=kind, period=period, model=model,
                time=_parse_time(stamp), issued_at=issued_at, **values,
            ))
    return records


class _OpenMeteoBase(Source):
    license = "CC BY 4.0"
    attribution = "Weather data by Open-Meteo.com"
    homepage = "https://open-meteo.com/"

    async def _get(self, client: httpx.AsyncClient, url: str, params: dict) -> dict:
        response = await client.get(url, params=params)
        response.raise_for_status()
        return response.json()


class OpenMeteoForecast(_OpenMeteoBase):
    id = "open-meteo"
    name = "Open-Meteo forecast"
    kind = Kind.FORECAST
    url = "https://api.open-meteo.com/v1/forecast"

    async def fetch(self, client, location: Location, settings: Settings, window=None):
        payload = await self._get(client, self.url, {
            "latitude": location.latitude,
            "longitude": location.longitude,
            "hourly": ",".join(HOURLY_FIELDS),
            "forecast_days": 7,
            "timezone": "UTC",
        })
        return parse_open_meteo(payload, source=self.id, kind=self.kind, issued_at=now_utc())


class OpenMeteoArchive(_OpenMeteoBase):
    id = "open-meteo-archive"
    name = "Open-Meteo historical (ERA5 reanalysis)"
    kind = Kind.REANALYSIS
    url = "https://archive-api.open-meteo.com/v1/archive"
    needs_window = True

    async def fetch(self, client, location: Location, settings: Settings, window: Window | None = None):
        assert window, "history needs a date range"
        payload = await self._get(client, self.url, {
            "latitude": location.latitude,
            "longitude": location.longitude,
            "start_date": window.start.isoformat(),
            "end_date": window.end.isoformat(),
            "hourly": ",".join(ARCHIVE_HOURLY),
            "timezone": "UTC",
        })
        return parse_open_meteo(payload, source=self.id, kind=self.kind)


class OpenMeteoClimate(_OpenMeteoBase):
    id = "open-meteo-climate"
    name = "Open-Meteo climate projections (CMIP6, HighResMIP)"
    kind = Kind.PROJECTION
    url = "https://climate-api.open-meteo.com/v1/climate"
    needs_window = True
    # complete data (cloud cover included); EC_Earth3P_HR answers all nulls for some places
    default_model = "MRI_AGCM3_2_S"

    def __init__(self, model: str | None = None):
        self.model = model or self.default_model

    async def fetch(self, client, location: Location, settings: Settings, window: Window | None = None):
        assert window, "climate needs a date range"
        payload = await self._get(client, self.url, {
            "latitude": location.latitude,
            "longitude": location.longitude,
            "start_date": window.start.isoformat(),
            "end_date": window.end.isoformat(),
            "models": self.model,
            "daily": ",".join(CLIMATE_DAILY),
        })
        return parse_open_meteo(payload, source=self.id, kind=self.kind, model=self.model)

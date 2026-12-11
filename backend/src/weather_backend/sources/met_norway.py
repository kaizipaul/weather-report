"""MET Norway (yr.no) Locationforecast 2.0. Free, CC BY 4.0, needs an identifying User-Agent.

https://api.met.no/weatherapi/locationforecast/2.0/documentation
"""

from datetime import datetime

from ..conditions import from_met_norway
from ..config import Settings
from ..models import Kind, Location, WeatherRecord
from ..units import ms_to_kph
from .base import Source, coord, now_utc


def parse_met_norway(payload: dict, *, issued_at: datetime | None = None) -> list[WeatherRecord]:
    records = []
    for step in payload.get("properties", {}).get("timeseries", []):
        data = step.get("data", {})
        now = data.get("instant", {}).get("details", {})
        # only next_1_hours belongs to this hour; further out, steps are 6-hourly and
        # their next_6_hours precipitation would be counted six times over if stored
        hour = data.get("next_1_hours") or {}
        symbol = (hour.get("summary") or (data.get("next_6_hours") or {}).get("summary") or {})
        records.append(WeatherRecord(
            source=MetNorway.id,
            kind=Kind.FORECAST,
            time=datetime.fromisoformat(step["time"].replace("Z", "+00:00")),
            issued_at=issued_at,
            temperature_c=now.get("air_temperature"),
            dew_point_c=now.get("dew_point_temperature"),
            humidity_pct=now.get("relative_humidity"),
            pressure_hpa=now.get("air_pressure_at_sea_level"),
            wind_speed_kph=ms_to_kph(now.get("wind_speed")),
            wind_gust_kph=ms_to_kph(now.get("wind_speed_of_gust")),
            wind_dir_deg=now.get("wind_from_direction"),
            cloud_cover_pct=now.get("cloud_area_fraction"),
            uv_index=now.get("ultraviolet_index_clear_sky"),
            precip_mm=(hour.get("details") or {}).get("precipitation_amount"),
            precip_prob_pct=(hour.get("details") or {}).get("probability_of_precipitation"),
            condition=from_met_norway(symbol.get("symbol_code")),
        ))
    return records


class MetNorway(Source):
    id = "met-norway"
    name = "MET Norway Locationforecast"
    kind = Kind.FORECAST
    license = "CC BY 4.0"
    attribution = "Data from MET Norway"
    homepage = "https://api.met.no/"
    url = "https://api.met.no/weatherapi/locationforecast/2.0/compact"

    async def fetch(self, client, location: Location, settings: Settings, window=None):
        response = await client.get(self.url, params={
            "lat": coord(location.latitude),
            "lon": coord(location.longitude),
        })
        response.raise_for_status()
        return parse_met_norway(response.json(), issued_at=now_utc())

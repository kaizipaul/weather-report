"""WeatherAPI.com: forecasts. Needs a key (WEATHERAPI_KEY). https://www.weatherapi.com/docs/"""

from datetime import UTC, datetime

from ..conditions import from_weatherapi
from ..config import Settings
from ..models import Kind, Location, WeatherRecord
from .base import Source, now_utc


def parse_weatherapi(payload: dict, *, issued_at: datetime | None = None) -> list[WeatherRecord]:
    records = []
    for day in payload.get("forecast", {}).get("forecastday", []):
        for hour in day.get("hour", []):
            chance = max(hour.get("chance_of_rain") or 0, hour.get("chance_of_snow") or 0)
            records.append(WeatherRecord(
                source=WeatherApi.id,
                kind=Kind.FORECAST,
                time=datetime.fromtimestamp(hour["time_epoch"], UTC),
                issued_at=issued_at,
                temperature_c=hour.get("temp_c"),
                feels_like_c=hour.get("feelslike_c"),
                dew_point_c=hour.get("dewpoint_c"),
                humidity_pct=hour.get("humidity"),
                pressure_hpa=hour.get("pressure_mb"),
                wind_speed_kph=hour.get("wind_kph"),
                wind_gust_kph=hour.get("gust_kph"),
                wind_dir_deg=hour.get("wind_degree"),
                precip_mm=hour.get("precip_mm"),
                precip_prob_pct=chance,
                cloud_cover_pct=hour.get("cloud"),
                visibility_km=hour.get("vis_km"),
                uv_index=hour.get("uv"),
                condition=from_weatherapi((hour.get("condition") or {}).get("code")),
            ))
    return records


class WeatherApi(Source):
    id = "weatherapi"
    name = "WeatherAPI.com"
    kind = Kind.FORECAST
    license = "Commercial (WeatherAPI.com terms)"
    attribution = "Powered by WeatherAPI.com"
    homepage = "https://www.weatherapi.com/"
    url = "https://api.weatherapi.com/v1/forecast.json"

    def available(self, settings: Settings) -> bool:
        return bool(settings.weatherapi_key)

    async def fetch(self, client, location: Location, settings: Settings, window=None):
        response = await client.get(self.url, params={
            "key": settings.weatherapi_key,
            "q": f"{location.latitude},{location.longitude}",
            "days": 3,  # the free plan's limit
            "aqi": "no",
            "alerts": "no",
        })
        response.raise_for_status()
        return parse_weatherapi(response.json(), issued_at=now_utc())

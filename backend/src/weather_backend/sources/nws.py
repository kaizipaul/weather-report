"""US National Weather Service (api.weather.gov). Free, public domain, US only.

Two calls: /points/{lat},{lon} names the forecast grid, then its hourly forecast.
https://www.weather.gov/documentation/services-web-api
"""

from datetime import UTC, datetime

from ..conditions import from_nws_icon
from ..config import Settings
from ..models import Kind, Location, WeatherRecord
from ..units import compass_to_deg, f_to_c, parse_mph_range
from .base import Source, SourceUnavailable, coord, now_utc


def _value(field: dict | None) -> float | None:
    return field.get("value") if isinstance(field, dict) else None


def parse_nws_hourly(payload: dict, *, issued_at: datetime | None = None) -> list[WeatherRecord]:
    records = []
    for period in payload.get("properties", {}).get("periods", []):
        temp = period.get("temperature")
        if period.get("temperatureUnit") == "F":
            temp = f_to_c(temp)
        records.append(WeatherRecord(
            source=Nws.id,
            kind=Kind.FORECAST,
            time=datetime.fromisoformat(period["startTime"]).astimezone(UTC),
            issued_at=issued_at,
            temperature_c=temp,
            dew_point_c=_value(period.get("dewpoint")),
            humidity_pct=_value(period.get("relativeHumidity")),
            precip_prob_pct=_value(period.get("probabilityOfPrecipitation")),
            wind_speed_kph=parse_mph_range(period.get("windSpeed")),
            wind_dir_deg=compass_to_deg(period.get("windDirection")),
            condition=from_nws_icon(period.get("icon")),
        ))
    return records


class Nws(Source):
    id = "nws"
    name = "US National Weather Service"
    kind = Kind.FORECAST
    license = "Public domain (US government)"
    attribution = "Data from the US National Weather Service"
    homepage = "https://www.weather.gov/"
    coverage = "United States and its territories"
    url = "https://api.weather.gov"

    def covers(self, location: Location) -> bool:
        # a generous box around the US, Alaska, Hawaii and the Pacific and Caribbean
        # territories; /points answers 404 for anything else it doesn't cover
        return -15 <= location.latitude <= 72 and (
            -180 <= location.longitude <= -64 or 144 <= location.longitude <= 180
        )

    async def fetch(self, client, location: Location, settings: Settings, window=None):
        headers = {"Accept": "application/geo+json"}
        point = await client.get(
            f"{self.url}/points/{coord(location.latitude)},{coord(location.longitude)}",
            headers=headers,
        )
        if point.status_code == 404:
            raise SourceUnavailable("outside NWS coverage")
        point.raise_for_status()
        hourly_url = point.json()["properties"]["forecastHourly"]
        response = await client.get(hourly_url, headers=headers)
        response.raise_for_status()
        return parse_nws_hourly(response.json(), issued_at=now_utc())

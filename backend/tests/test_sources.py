from datetime import UTC, datetime

import httpx
import pytest
from conftest import load

from weather_backend.conditions import from_met_norway, from_nws_icon, from_weatherapi
from weather_backend.config import Settings
from weather_backend.models import Kind, Location, Period
from weather_backend.sources import SourceUnavailable
from weather_backend.sources.met_norway import parse_met_norway
from weather_backend.sources.nws import Nws, parse_nws_hourly
from weather_backend.sources.open_meteo import parse_open_meteo
from weather_backend.sources.weatherapi import WeatherApi, parse_weatherapi
from weather_backend.units import compass_to_deg, parse_mph_range

LONDON = Location(id=1, name="London", latitude=51.5072, longitude=-0.1276)
NEW_YORK = Location(id=2, name="New York", latitude=40.7128, longitude=-74.006)


def test_open_meteo_forecast():
    records = parse_open_meteo(load("open_meteo_forecast.json"), source="open-meteo", kind=Kind.FORECAST)
    first = records[0]
    assert len(records) == 2
    assert first.time == datetime(2026, 12, 11, 14, tzinfo=UTC)
    assert first.temperature_c == 5.8
    assert first.visibility_km == 24.14  # metres to km
    assert first.condition == 2
    assert first.period == Period.HOUR


def test_open_meteo_archive_is_reanalysis():
    records = parse_open_meteo(load("open_meteo_archive.json"), source="open-meteo-archive",
                               kind=Kind.REANALYSIS)
    assert len(records) == 3
    assert {r.kind for r in records} == {Kind.REANALYSIS}
    assert records[0].time == datetime(2025, 1, 1, tzinfo=UTC)
    assert records[0].temperature_c is not None


def test_open_meteo_climate_is_daily():
    records = parse_open_meteo(load("open_meteo_climate.json"), source="open-meteo-climate",
                               kind=Kind.PROJECTION, model="MRI_AGCM3_2_S")
    assert [r.period for r in records] == [Period.DAY] * 3
    day = records[0]
    assert day.time == datetime(2050, 1, 1, tzinfo=UTC)
    assert (day.temperature_c, day.temperature_max_c, day.temperature_min_c) == (9.1, 12.2, 7.0)
    assert day.precip_mm == 14.43
    assert day.model == "MRI_AGCM3_2_S"


def test_met_norway():
    records = parse_met_norway(load("met_norway.json"))
    first = records[0]
    assert first.time == datetime(2026, 12, 11, 14, tzinfo=UTC)
    assert first.temperature_c == 5.6
    assert first.wind_speed_kph == pytest.approx(3.1 * 3.6)
    assert first.precip_mm == 0.0
    assert first.condition == 2  # partlycloudy_day
    six_hourly = records[-1]
    assert six_hourly.precip_mm is None  # a 6-hour total must not land on one hour
    assert six_hourly.condition == 3  # falls back to the 6-hour symbol: cloudy


def test_nws_converts_units():
    records = parse_nws_hourly(load("nws_hourly.json"))
    first = records[0]
    assert first.time == datetime(2026, 12, 11, 14, tzinfo=UTC)  # 09:00 -05:00
    assert first.temperature_c == pytest.approx((44 - 32) * 5 / 9, abs=0.01)
    assert first.wind_speed_kph == pytest.approx(6 * 1.609344, abs=0.01)
    assert first.wind_dir_deg == 315  # NW
    assert first.precip_prob_pct == 9
    assert first.condition == 2  # bkn


def test_weatherapi():
    records = parse_weatherapi(load("weatherapi.json"))
    first = records[0]
    assert first.time == datetime(2026, 12, 11, 0, tzinfo=UTC)
    assert first.temperature_c == 9.4
    assert first.precip_prob_pct == 50
    assert first.condition == 80  # 1240 light rain shower


@pytest.mark.parametrize(("code", "wmo"), [(1000, 0), (1195, 65), (1276, 95), (9999, None), (None, None)])
def test_weatherapi_codes(code, wmo):
    assert from_weatherapi(code) == wmo


@pytest.mark.parametrize(("symbol", "wmo"), [
    ("clearsky_day", 0), ("heavyrainshowers_polartwilight", 82),
    ("lightsnowandthunder", 95), ("unknown", None), (None, None),
])
def test_met_norway_symbols(symbol, wmo):
    assert from_met_norway(symbol) == wmo


@pytest.mark.parametrize(("url", "wmo"), [
    ("https://api.weather.gov/icons/land/day/bkn?size=small", 2),
    ("https://api.weather.gov/icons/land/night/rain,40/tsra,60?size=small", 63),
    ("https://api.weather.gov/icons/land/day/wind_skc?size=small", 0),
    (None, None),
])
def test_nws_icons(url, wmo):
    assert from_nws_icon(url) == wmo


def test_units():
    assert parse_mph_range("5 to 15 mph") == pytest.approx(10 * 1.609344, abs=0.01)
    assert compass_to_deg("SSW") == 202.5
    assert compass_to_deg("?") is None


def test_weatherapi_needs_a_key():
    assert not WeatherApi().available(Settings(weatherapi_key=""))
    assert WeatherApi().available(Settings(weatherapi_key="x"))


def test_nws_coverage():
    assert Nws().covers(NEW_YORK)
    assert not Nws().covers(LONDON)


async def test_nws_fetch_follows_the_grid():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.path)
        if request.url.path.startswith("/points/"):
            return httpx.Response(200, json=load("nws_points.json"))
        return httpx.Response(200, json=load("nws_hourly.json"))

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        records = await Nws().fetch(client, NEW_YORK, Settings())
    assert seen == ["/points/40.7128,-74.0060", "/gridpoints/OKX/33,42/forecast/hourly"]
    assert len(records) == 3


async def test_nws_outside_coverage():
    transport = httpx.MockTransport(lambda r: httpx.Response(404, json={}))
    async with httpx.AsyncClient(transport=transport) as client:
        with pytest.raises(SourceUnavailable):
            await Nws().fetch(client, NEW_YORK, Settings())

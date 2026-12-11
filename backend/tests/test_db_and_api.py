"""End to end: migrate, add a place, ingest from mocked sources, read it back over HTTP."""

from datetime import UTC, date, datetime, timedelta

import httpx
import pytest
from conftest import load

from weather_backend.api.app import create_app
from weather_backend.config import Settings
from weather_backend.ingest import ingest
from weather_backend.models import Kind, LocationIn, Period, WeatherRecord
from weather_backend.sources import FORECAST_SOURCES, HISTORY_SOURCES
from weather_backend.sources.base import Source

SETTINGS = Settings(weatherapi_key="test")


class FakeForecast(Source):
    """Forecasts for the next few hours, starting now, so the API's 'from now' window finds them."""

    kind = Kind.FORECAST
    license = attribution = homepage = "test"

    def __init__(self, id, temps):
        self.id = self.name = id
        self.temps = temps

    async def fetch(self, client, location, settings, window=None):
        now = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
        return [
            WeatherRecord(source=self.id, kind=Kind.FORECAST, time=now + timedelta(hours=i),
                          temperature_c=t, condition=2)
            for i, t in enumerate(self.temps)
        ]


class Broken(FakeForecast):
    async def fetch(self, client, location, settings, window=None):
        raise RuntimeError("boom")


async def test_location_upsert_is_idempotent(store):
    a = await store.add_location(LocationIn(name="London", latitude=51.50721, longitude=-0.12758))
    b = await store.add_location(LocationIn(name="London, UK", latitude=51.5072, longitude=-0.1276))
    assert a.id == b.id
    assert (await store.get_location(a.id)).name == "London, UK"


async def test_real_parsers_through_the_database(store):
    """Every real source, fed its saved response, lands in the database."""
    fixtures = {
        "api.open-meteo.com": "open_meteo_forecast.json",
        "api.met.no": "met_norway.json",
        "api.weatherapi.com": "weatherapi.json",
        "archive-api.open-meteo.com": "open_meteo_archive.json",
    }

    def handler(request):
        if request.url.host == "api.weather.gov":
            name = "nws_points.json" if "/points/" in request.url.path else "nws_hourly.json"
            return httpx.Response(200, json=load(name))
        return httpx.Response(200, json=load(fixtures[request.url.host]))

    transport = httpx.MockTransport(handler)
    london = await store.add_location(LocationIn(name="London", latitude=51.5072, longitude=-0.1276))
    nyc = await store.add_location(LocationIn(name="New York", latitude=40.7128, longitude=-74.006))

    results = await ingest(store, FORECAST_SOURCES, [london, nyc], SETTINGS, transport=transport)
    status = {(r.source, r.location_id): r.status for r in results}
    assert status[("nws", london.id)] == "skipped"  # outside the US
    assert status[("nws", nyc.id)] == "ok"
    assert all(s == "ok" for (src, _), s in status.items() if src != "nws")

    from weather_backend.models import Window
    window = Window(start=date(2025, 1, 1), end=date(2025, 1, 1))
    [hist] = await ingest(store, HISTORY_SOURCES, [london], SETTINGS, window, transport=transport)
    assert hist.status == "ok" and hist.records == 3

    # running again updates rows instead of duplicating them
    await ingest(store, FORECAST_SOURCES, [london], SETTINGS, transport=transport)
    rows = await store.records(london.id, kind=Kind.FORECAST, period=Period.HOUR,
                               start=datetime(2000, 1, 1, tzinfo=UTC), end=datetime(2100, 1, 1, tzinfo=UTC))
    assert len(rows) == 2 + 4 + 3  # open-meteo + met-norway + weatherapi

    days = await store.daily_from_hourly(london.id, kind=Kind.REANALYSIS, source="open-meteo-archive",
                                         start=datetime(2025, 1, 1, tzinfo=UTC),
                                         end=datetime(2025, 1, 2, tzinfo=UTC))
    assert len(days) == 1 and days[0].temperature_min_c <= days[0].temperature_max_c


async def test_api(store):
    london = await store.add_location(LocationIn(name="London", latitude=51.5072, longitude=-0.1276))
    sources = [FakeForecast("a", [10, 11]), FakeForecast("b", [12, 13]), Broken("c", [])]
    results = await ingest(store, sources, [london], SETTINGS)
    assert [r.status for r in results] == ["ok", "ok", "failed"]

    app = create_app(SETTINGS, store=store)
    async with app.router.lifespan_context(app), httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as http:
        assert (await http.get("/health")).json() == {"status": "ok"}

        blended = (await http.get(f"/v1/locations/{london.id}/forecast?hours=24")).json()
        assert [h["temperature_c"] for h in blended] == [11, 12]
        assert blended[0]["sources"] == ["a", "b"]
        assert blended[0]["spread"] == {"temperature_c": 2}

        raw = (await http.get(f"/v1/locations/{london.id}/forecast?source=all")).json()
        assert len(raw) == 4

        assert (await http.get("/v1/locations/999/forecast")).status_code == 404
        assert (await http.get(f"/v1/locations/{london.id}/forecast?source=nope")).status_code == 400

        oslo = {"name": "Oslo", "latitude": 59.91, "longitude": 10.75}
        created = await http.post("/v1/locations", json=oslo)
        assert created.status_code == 201
        assert len((await http.get("/v1/locations")).json()) == 2

        sources_list = {s["id"]: s for s in (await http.get("/v1/sources")).json()}
        assert sources_list["weatherapi"]["enabled"] is True
        assert sources_list["open-meteo-climate"]["kind"] == "projection"

        runs = (await http.get("/v1/ingestion-runs")).json()
        assert {r["status"] for r in runs} == {"ok", "failed"}

        bad = await http.get(f"/v1/locations/{london.id}/history?start=2025-02-01&end=2025-01-01")
        assert bad.status_code == 400


@pytest.mark.parametrize("path", ["/health", "/v1/sources"])
def test_openapi_lists(path):
    assert path in create_app(SETTINGS).openapi()["paths"]


async def test_http_errors_and_empty_answers(store):
    london = await store.add_location(LocationIn(name="London", latitude=51.5072, longitude=-0.1276))
    from weather_backend.sources.met_norway import MetNorway

    teapot = httpx.MockTransport(lambda r: httpx.Response(418))
    [r] = await ingest(store, [MetNorway()], [london], SETTINGS, transport=teapot)
    assert (r.status, r.error) == ("failed", "HTTP 418 from api.met.no")

    empty = httpx.MockTransport(lambda r: httpx.Response(200, json={"properties": {"timeseries": []}}))
    [r] = await ingest(store, [MetNorway()], [london], SETTINGS, transport=empty)
    assert (r.status, r.error) == ("skipped", "no data returned")

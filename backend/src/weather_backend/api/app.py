"""The HTTP API the Weather Report app (and anyone else) reads from."""

from contextlib import asynccontextmanager
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware

from ..config import Settings, get_settings
from ..db import Store
from ..models import BlendedRecord, Kind, Location, LocationIn, Period, WeatherRecord
from ..processing.blend import blend
from ..sources import ALL_SOURCES


def create_app(settings: Settings | None = None, store: Store | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        own = store is None
        app.state.store = store or await Store.open(settings.database_url, min_size=1, max_size=10)
        yield
        if own:
            await app.state.store.close()

    app = FastAPI(
        title="Weather Report data API",
        version="0.1.0",
        description="Weather and climate data from several sources, in one shape.",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )

    def get_store(request: Request) -> Store:
        return request.app.state.store

    StoreDep = Annotated[Store, Depends(get_store)]

    async def get_loc(location_id: int, store: StoreDep) -> Location:
        loc = await store.get_location(location_id)
        if loc is None:
            raise HTTPException(404, "No such location")
        return loc

    LocDep = Annotated[Location, Depends(get_loc)]

    def day_start(d: date) -> datetime:
        return datetime.combine(d, time(), UTC)

    @app.get("/health")
    async def health(store: StoreDep):
        try:
            await store.ping()
        except Exception:
            raise HTTPException(503, "database unreachable") from None
        return {"status": "ok"}

    @app.get("/v1/sources")
    async def sources():
        return [
            {**s.describe(), "enabled": s.available(settings)} for s in ALL_SOURCES.values()
        ]

    @app.get("/v1/locations", response_model=list[Location])
    async def locations(store: StoreDep):
        return await store.list_locations()

    @app.post("/v1/locations", response_model=Location, status_code=201)
    async def add_location(body: LocationIn, store: StoreDep):
        return await store.add_location(body)

    @app.get("/v1/locations/{location_id}", response_model=Location)
    async def location(loc: LocDep):
        return loc

    @app.get("/v1/locations/{location_id}/forecast",
             response_model=list[BlendedRecord] | list[WeatherRecord])
    async def forecast(
        loc: LocDep,
        store: StoreDep,
        source: Annotated[str, Query(description="'blend' for the consensus, 'all' for every "
                                                 "source's own rows, or one source id")] = "blend",
        hours: Annotated[int, Query(ge=1, le=240)] = 48,
    ):
        now = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
        only = None if source in ("blend", "all") else [source]
        if only and only[0] not in ALL_SOURCES:
            raise HTTPException(400, f"Unknown source {source!r}")
        rows = await store.records(loc.id, kind=Kind.FORECAST, period=Period.HOUR,
                                   start=now, end=now + timedelta(hours=hours), sources=only)
        return blend(rows) if source == "blend" else rows

    @app.get("/v1/locations/{location_id}/history", response_model=list[WeatherRecord])
    async def history(
        loc: LocDep,
        store: StoreDep,
        start: date,
        end: date,
        period: Period = Period.DAY,
    ):
        if end < start or (end - start).days > 3660:
            raise HTTPException(400, "end must be after start, at most 10 years apart")
        lo, hi = day_start(start), day_start(end + timedelta(days=1))
        if period == Period.DAY:
            return await store.daily_from_hourly(loc.id, kind=Kind.REANALYSIS, start=lo, end=hi,
                                                 source="open-meteo-archive")
        if (end - start).days > 92:
            raise HTTPException(400, "hourly history is limited to 92 days a request")
        return await store.records(loc.id, kind=Kind.REANALYSIS, period=Period.HOUR,
                                   start=lo, end=hi)

    @app.get("/v1/locations/{location_id}/climate", response_model=list[WeatherRecord])
    async def climate(loc: LocDep, store: StoreDep, start: date, end: date):
        if end < start:
            raise HTTPException(400, "end must be after start")
        return await store.records(loc.id, kind=Kind.PROJECTION, period=Period.DAY,
                                   start=day_start(start), end=day_start(end + timedelta(days=1)))

    @app.get("/v1/ingestion-runs")
    async def runs(store: StoreDep, limit: Annotated[int, Query(ge=1, le=500)] = 50):
        return await store.recent_runs(limit)

    return app

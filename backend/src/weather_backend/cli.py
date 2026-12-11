"""Command line: `weather-backend migrate | add-location | ingest | serve`."""

import argparse
import asyncio
import logging
from datetime import date

import psycopg

from .config import get_settings
from .db import Store, migrate
from .ingest import ingest
from .models import LocationIn, Window
from .sources import CLIMATE_SOURCES, FORECAST_SOURCES, HISTORY_SOURCES
from .sources.open_meteo import OpenMeteoClimate


async def _migrate() -> None:
    async with await psycopg.AsyncConnection.connect(get_settings().database_url) as conn:
        applied = await migrate(conn)
    print("applied:", ", ".join(applied) if applied else "nothing, up to date")


async def _add_location(args) -> None:
    store = await Store.open(get_settings().database_url)
    try:
        loc = await store.add_location(LocationIn(
            name=args.name, latitude=args.lat, longitude=args.lon,
            country=args.country, timezone=args.timezone,
        ))
        print(f"location {loc.id}: {loc.name} ({loc.latitude}, {loc.longitude})")
    finally:
        await store.close()


async def _ingest(args) -> None:
    settings = get_settings()
    if args.what == "forecast":
        sources, window = FORECAST_SOURCES, None
    else:
        if not (args.start and args.end):
            raise SystemExit(f"{args.what} needs --start and --end")
        window = Window(start=args.start, end=args.end)
        sources = HISTORY_SOURCES if args.what == "history" else (
            [OpenMeteoClimate(args.model)] if args.model else CLIMATE_SOURCES
        )
    if args.source:
        sources = [s for s in sources if s.id in args.source]
    store = await Store.open(settings.database_url)
    try:
        locations = await store.list_locations()
        if args.location:
            locations = [loc for loc in locations if loc.id in args.location]
        if not locations:
            raise SystemExit("no locations yet: add one with `weather-backend add-location`")
        results = await ingest(store, sources, locations, settings, window)
    finally:
        await store.close()
    for r in results:
        extra = f"  {r.error}" if r.error else ""
        print(f"{r.status:8} {r.source:20} location {r.location_id:<5} {r.records:>6} rows{extra}")
    if any(r.status == "failed" for r in results):
        raise SystemExit(1)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(prog="weather-backend")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("migrate", help="create or update the database tables")

    add = sub.add_parser("add-location", help="start collecting data for a place")
    add.add_argument("name")
    add.add_argument("--lat", type=float, required=True)
    add.add_argument("--lon", type=float, required=True)
    add.add_argument("--country")
    add.add_argument("--timezone")

    ing = sub.add_parser("ingest", help="fetch and store data from the sources")
    ing.add_argument("what", choices=["forecast", "history", "climate"])
    ing.add_argument("--start", type=date.fromisoformat)
    ing.add_argument("--end", type=date.fromisoformat)
    ing.add_argument("--model", help="climate model: MRI_AGCM3_2_S (default), MPI_ESM1_2_XR, ...")
    ing.add_argument("--source", action="append", help="only this source id (repeatable)")
    ing.add_argument("--location", type=int, action="append", help="only this location id")

    serve = sub.add_parser("serve", help="run the HTTP API")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8000)

    args = parser.parse_args()
    if args.command == "migrate":
        asyncio.run(_migrate())
    elif args.command == "add-location":
        asyncio.run(_add_location(args))
    elif args.command == "ingest":
        asyncio.run(_ingest(args))
    elif args.command == "serve":
        import uvicorn

        uvicorn.run("weather_backend.api.app:create_app", factory=True,
                    host=args.host, port=args.port)


if __name__ == "__main__":
    main()

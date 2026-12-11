"""Fetch every source for every place, normalize, and store. Run on a schedule (cron)."""

import asyncio
import logging
from dataclasses import dataclass

import httpx

from .config import Settings
from .db import Store
from .models import Location, Window
from .sources import Source, SourceUnavailable

log = logging.getLogger(__name__)

RETRY_STATUSES = {429, 500, 502, 503, 504}


@dataclass
class RunResult:
    source: str
    location_id: int
    status: str  # ok, skipped or failed
    records: int = 0
    error: str | None = None


def _describe(exc: httpx.HTTPError) -> str:
    if isinstance(exc, httpx.HTTPStatusError):
        return f"HTTP {exc.response.status_code} from {exc.request.url.host}"
    return f"{type(exc).__name__} reaching {exc.request.url.host}"


async def _fetch_with_retry(source: Source, client, location, settings, window, attempts=3):
    for attempt in range(attempts):
        try:
            return await source.fetch(client, location, settings, window)
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code not in RETRY_STATUSES or attempt == attempts - 1:
                raise
        except httpx.TransportError:
            if attempt == attempts - 1:
                raise
        await asyncio.sleep(2 ** attempt)  # 1s, 2s: free APIs throttle bursts
    raise AssertionError("unreachable")


async def ingest_one(
    store: Store,
    client: httpx.AsyncClient,
    source: Source,
    location: Location,
    settings: Settings,
    window: Window | None = None,
) -> RunResult:
    if not source.available(settings) or not source.covers(location):
        return RunResult(source.id, location.id, "skipped")
    run_id = await store.start_run(source.id, location.id)
    try:
        records = await _fetch_with_retry(source, client, location, settings, window)
        count = await store.upsert_records(location.id, records)
    except SourceUnavailable as exc:
        await store.finish_run(run_id, "skipped", error=str(exc))
        return RunResult(source.id, location.id, "skipped", error=str(exc))
    except httpx.HTTPError as exc:
        error = _describe(exc)
        log.warning("%s failed for %s: %s", source.id, location.name, error)
        await store.finish_run(run_id, "failed", error=error)
        return RunResult(source.id, location.id, "failed", error=error)
    except Exception as exc:  # one source failing must not stop the others
        log.exception("%s failed for %s", source.id, location.name)
        await store.finish_run(run_id, "failed", error=repr(exc)[:500])
        return RunResult(source.id, location.id, "failed", error=repr(exc)[:500])
    if count == 0:
        # an answer with nothing in it (e.g. a model with no data for this place)
        await store.finish_run(run_id, "skipped", error="no data returned")
        return RunResult(source.id, location.id, "skipped", error="no data returned")
    await store.finish_run(run_id, "ok", records=count)
    return RunResult(source.id, location.id, "ok", records=count)


async def ingest(
    store: Store,
    sources: list[Source],
    locations: list[Location],
    settings: Settings,
    window: Window | None = None,
    *,
    concurrency: int = 4,
    transport: httpx.AsyncBaseTransport | None = None,
) -> list[RunResult]:
    gate = asyncio.Semaphore(concurrency)
    async with httpx.AsyncClient(
        timeout=settings.http_timeout_s,
        headers={"User-Agent": settings.user_agent},
        follow_redirects=True,
        transport=transport,
    ) as client:

        async def one(source: Source, location: Location) -> RunResult:
            async with gate:
                return await ingest_one(store, client, source, location, settings, window)

        return await asyncio.gather(*(one(s, loc) for loc in locations for s in sources))

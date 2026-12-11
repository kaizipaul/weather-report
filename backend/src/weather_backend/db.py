"""Postgres access: migrations, locations, records and the ingestion log."""

from datetime import datetime
from importlib import resources

from psycopg import AsyncConnection
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

from .models import VARIABLES, Kind, Location, LocationIn, Period, WeatherRecord

RECORD_COLUMNS = ("source", "model", "kind", "period", "time", "issued_at", *VARIABLES, "condition")


async def migrate(conn: AsyncConnection) -> list[str]:
    """Apply the SQL files in migrations/ that haven't run yet, in name order."""
    await conn.execute(
        "CREATE TABLE IF NOT EXISTS schema_migrations "
        "(name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())"
    )
    await conn.commit()
    done = {row[0] for row in await (await conn.execute("SELECT name FROM schema_migrations")).fetchall()}
    files = sorted(
        (f for f in resources.files("weather_backend.migrations").iterdir() if f.name.endswith(".sql")),
        key=lambda f: f.name,
    )
    applied = []
    for file in files:
        if file.name in done:
            continue
        async with conn.transaction():
            await conn.execute(file.read_text())
            await conn.execute("INSERT INTO schema_migrations (name) VALUES (%s)", (file.name,))
        applied.append(file.name)
    return applied


class Store:
    """Everything the API and the ingester read and write, over a connection pool."""

    def __init__(self, pool: AsyncConnectionPool):
        self.pool = pool

    @classmethod
    async def open(cls, url: str, **kwargs) -> "Store":
        pool = AsyncConnectionPool(url, open=False, kwargs={"row_factory": dict_row}, **kwargs)
        await pool.open(wait=True)
        return cls(pool)

    async def close(self) -> None:
        await self.pool.close()

    async def ping(self) -> bool:
        async with self.pool.connection() as conn:
            await conn.execute("SELECT 1")
        return True

    # locations

    async def add_location(self, loc: LocationIn) -> Location:
        async with self.pool.connection() as conn:
            row = await (await conn.execute(
                """
                INSERT INTO locations (name, latitude, longitude, country, timezone)
                VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (latitude, longitude) DO UPDATE
                   SET name = EXCLUDED.name,
                       country = COALESCE(EXCLUDED.country, locations.country),
                       timezone = COALESCE(EXCLUDED.timezone, locations.timezone)
                RETURNING id, name, latitude, longitude, country, timezone
                """,
                (loc.name, round(loc.latitude, 4), round(loc.longitude, 4), loc.country, loc.timezone),
            )).fetchone()
        return Location(**row)

    async def list_locations(self) -> list[Location]:
        async with self.pool.connection() as conn:
            rows = await (await conn.execute(
                "SELECT id, name, latitude, longitude, country, timezone FROM locations ORDER BY id"
            )).fetchall()
        return [Location(**r) for r in rows]

    async def get_location(self, location_id: int) -> Location | None:
        async with self.pool.connection() as conn:
            row = await (await conn.execute(
                "SELECT id, name, latitude, longitude, country, timezone FROM locations WHERE id = %s",
                (location_id,),
            )).fetchone()
        return Location(**row) if row else None

    # records

    async def upsert_records(self, location_id: int, records: list[WeatherRecord]) -> int:
        if not records:
            return 0
        cols = ", ".join(("location_id", *RECORD_COLUMNS))
        marks = ", ".join(["%s"] * (len(RECORD_COLUMNS) + 1))
        updates = ", ".join(
            f"{c} = EXCLUDED.{c}" for c in ("issued_at", *VARIABLES, "condition")
        )
        sql = (
            f"INSERT INTO weather_records ({cols}) VALUES ({marks}) "
            "ON CONFLICT (location_id, kind, period, source, model, time) "
            f"DO UPDATE SET {updates}, ingested_at = now()"
        )
        rows = [(location_id, *(getattr(r, c) for c in RECORD_COLUMNS)) for r in records]
        async with self.pool.connection() as conn, conn.cursor() as cur:
            await cur.executemany(sql, rows)
        return len(rows)

    async def records(
        self,
        location_id: int,
        *,
        kind: Kind,
        period: Period,
        start: datetime,
        end: datetime,
        sources: list[str] | None = None,
    ) -> list[WeatherRecord]:
        sql = (
            f"SELECT {', '.join(RECORD_COLUMNS)} FROM weather_records "
            "WHERE location_id = %s AND kind = %s AND period = %s AND time >= %s AND time < %s"
        )
        params: list = [location_id, kind.value, period.value, start, end]
        if sources:
            sql += " AND source = ANY(%s)"
            params.append(sources)
        sql += " ORDER BY time, source, model"
        async with self.pool.connection() as conn:
            rows = await (await conn.execute(sql, params)).fetchall()
        return [WeatherRecord(**r) for r in rows]

    async def daily_from_hourly(
        self, location_id: int, *, kind: Kind, start: datetime, end: datetime, source: str
    ) -> list[WeatherRecord]:
        """Roll hours up into days (UTC): mean, min and max temperature, total rain."""
        sql = """
            SELECT source, model, kind, 'day' AS period,
                   date_trunc('day', time, 'UTC') AS time,
                   AVG(temperature_c)   AS temperature_c,
                   MIN(temperature_c)   AS temperature_min_c,
                   MAX(temperature_c)   AS temperature_max_c,
                   AVG(humidity_pct)    AS humidity_pct,
                   AVG(pressure_hpa)    AS pressure_hpa,
                   AVG(wind_speed_kph)  AS wind_speed_kph,
                   MAX(wind_gust_kph)   AS wind_gust_kph,
                   SUM(precip_mm)       AS precip_mm,
                   AVG(cloud_cover_pct) AS cloud_cover_pct,
                   MAX(condition)       AS condition
              FROM weather_records
             WHERE location_id = %s AND kind = %s AND period = 'hour'
               AND source = %s AND time >= %s AND time < %s
             GROUP BY source, model, kind, 4, 5
             ORDER BY 5
        """
        async with self.pool.connection() as conn:
            rows = await (await conn.execute(sql, (location_id, kind.value, source, start, end))).fetchall()
        return [WeatherRecord(**r) for r in rows]

    # ingestion log

    async def start_run(self, source: str, location_id: int | None) -> int:
        async with self.pool.connection() as conn:
            row = await (await conn.execute(
                "INSERT INTO ingestion_runs (source, location_id) VALUES (%s, %s) RETURNING id",
                (source, location_id),
            )).fetchone()
        return row["id"]

    async def finish_run(self, run_id: int, status: str, records: int = 0, error: str | None = None):
        async with self.pool.connection() as conn:
            await conn.execute(
                "UPDATE ingestion_runs SET finished_at = now(), status = %s, records = %s, error = %s "
                "WHERE id = %s",
                (status, records, error, run_id),
            )

    async def recent_runs(self, limit: int = 50) -> list[dict]:
        async with self.pool.connection() as conn:
            return await (await conn.execute(
                "SELECT id, source, location_id, started_at, finished_at, status, records, error "
                "FROM ingestion_runs ORDER BY id DESC LIMIT %s",
                (limit,),
            )).fetchall()

-- Places we collect data for.
CREATE TABLE locations (
    id          BIGSERIAL PRIMARY KEY,
    name        TEXT NOT NULL,
    latitude    DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude   DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    country     TEXT,
    timezone    TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (latitude, longitude)
);

-- Every reading, forecast, reanalysis and projection, in one canonical shape.
-- One row per place, source, sub-model, kind, period and time; a newer forecast
-- for the same hour replaces the older one (issued_at says which run it is).
CREATE TABLE weather_records (
    location_id        BIGINT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
    source             TEXT NOT NULL,
    model              TEXT NOT NULL DEFAULT '',
    kind               TEXT NOT NULL CHECK (kind IN ('observed', 'forecast', 'reanalysis', 'projection')),
    period             TEXT NOT NULL CHECK (period IN ('hour', 'day')),
    time               TIMESTAMPTZ NOT NULL,
    issued_at          TIMESTAMPTZ,
    ingested_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

    temperature_c      REAL,
    temperature_min_c  REAL,
    temperature_max_c  REAL,
    feels_like_c       REAL,
    dew_point_c        REAL,
    humidity_pct       REAL,
    pressure_hpa       REAL,
    wind_speed_kph     REAL,
    wind_gust_kph      REAL,
    wind_dir_deg       REAL,
    precip_mm          REAL,
    precip_prob_pct    REAL,
    cloud_cover_pct    REAL,
    visibility_km      REAL,
    uv_index           REAL,
    condition          SMALLINT,  -- WMO 4677 code

    PRIMARY KEY (location_id, kind, period, source, model, time)
);

CREATE INDEX weather_records_lookup ON weather_records (location_id, kind, period, time);

-- A log of every fetch, so failures and gaps are visible.
CREATE TABLE ingestion_runs (
    id           BIGSERIAL PRIMARY KEY,
    source       TEXT NOT NULL,
    location_id  BIGINT REFERENCES locations(id) ON DELETE CASCADE,
    started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at  TIMESTAMPTZ,
    status       TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'ok', 'skipped', 'failed')),
    records      INTEGER NOT NULL DEFAULT 0,
    error        TEXT
);

CREATE INDEX ingestion_runs_recent ON ingestion_runs (started_at DESC);

-- With TimescaleDB (the Docker image has it), weather_records becomes a
-- hypertable: stored in time chunks, so range queries and retention stay fast
-- as years of data pile up. Plain Postgres works too, just slower at scale.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'timescaledb') THEN
        CREATE EXTENSION IF NOT EXISTS timescaledb;
        PERFORM create_hypertable('weather_records', 'time',
                                  chunk_time_interval => INTERVAL '30 days',
                                  if_not_exists => TRUE);
    END IF;
END
$$;

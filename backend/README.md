# Weather Report data backend

The foundation for turning Weather Report from an app that reads one weather API into a data product. It pulls weather and climate data from several sources, translates them all into one shape, stores them as time series and serves them over an HTTP API.

```mermaid
flowchart LR
  subgraph Sources
    OM[Open-Meteo forecast]
    MET[MET Norway]
    NWS[US NWS]
    WAPI[WeatherAPI.com]
    ERA[Open-Meteo archive<br/>ERA5, 1940 on]
    CMIP[Open-Meteo climate<br/>CMIP6 to 2050]
  end
  Sources -->|fetch + parse| ING[Ingester<br/>weather-backend ingest]
  ING -->|canonical records| DB[(Postgres + TimescaleDB<br/>weather_records)]
  ING -->|log| RUNS[(ingestion_runs)]
  DB --> API[FastAPI<br/>/v1/...]
  API -->|blend, roll up| APP[Weather Report app<br/>and other clients]
```

## The ideas

- **One canonical record.** Every source is translated into a `WeatherRecord` (`models.py`) with fixed units (°C, km/h, hPa, mm, %, km) and WMO weather codes (`conditions.py`). Code downstream never needs to know which supplier a number came from.
- **Four kinds of data**, in one table: `forecast`, `observed`, `reanalysis` (a model's reconstruction of the past) and `projection` (climate model runs decades ahead), each by `hour` or `day`.
- **Sources are plugins.** Each is a small class in `sources/` with a network `fetch` and a pure `parse_*` function. Parsers are tested against real saved responses in `tests/fixtures/`.
- **Blending is the product.** `/forecast` returns, hour by hour, the median of every source plus the `spread` between them: how much the forecasters agree. See `processing/blend.py`.
- **Failures are isolated and logged.** One source going down doesn't stop the others. Every fetch is recorded in `ingestion_runs`, readable at `/v1/ingestion-runs`.

## Sources

| id | What | Kind | Key | Coverage | License |
| --- | --- | --- | --- | --- | --- |
| `open-meteo` | Forecast, 7 days hourly | forecast | no | global | CC BY 4.0 |
| `met-norway` | MET Norway Locationforecast, ~10 days | forecast | no (User-Agent with contact) | global | CC BY 4.0 |
| `nws` | US National Weather Service, 156 hours | forecast | no (User-Agent with contact) | US only | public domain |
| `weatherapi` | WeatherAPI.com, 3 days hourly | forecast | `WEATHERAPI_KEY` | global | commercial terms |
| `open-meteo-archive` | ERA5 reanalysis, 1940 to ~5 days ago | reanalysis | no | global | CC BY 4.0 |
| `open-meteo-climate` | CMIP6 HighResMIP projections, daily to 2050 | projection | no | global | CC BY 4.0 |

To add a source, write a module in `src/weather_backend/sources/`, save a real response in `tests/fixtures/`, test its parser, and list it in `sources/__init__.py`.

## Run it

With Docker (Postgres with TimescaleDB, and the API):

```bash
cp backend/.env.example backend/.env    # add WEATHERAPI_KEY and CONTACT
docker compose up -d
docker compose run --rm ingest add-location London --lat 51.5072 --lon -0.1276
docker compose run --rm ingest ingest forecast
open http://localhost:8000/docs
```

Without Docker (Python 3.12+, any Postgres 14+):

```bash
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"
export DATABASE_URL=postgresql://user:pass@localhost:5432/weather
weather-backend migrate
weather-backend add-location "New York" --lat 40.7128 --lon -74.006
weather-backend ingest forecast
weather-backend ingest history --start 2024-01-01 --end 2024-12-31
weather-backend ingest climate --start 2040-01-01 --end 2050-12-31
weather-backend serve
```

## API

Interactive docs are served at `/docs`.

| Endpoint | Returns |
| --- | --- |
| `GET /health` | `ok` when the database answers |
| `GET /v1/sources` | the source catalog, with licenses and attribution |
| `GET, POST /v1/locations` | the places data is collected for |
| `GET /v1/locations/{id}/forecast?source=blend&hours=48` | the blended forecast; `source=all` for every source's rows, or one source id |
| `GET /v1/locations/{id}/history?start=&end=&period=day` | ERA5 history, rolled up by day (or `period=hour`, up to 92 days) |
| `GET /v1/locations/{id}/climate?start=&end=` | daily climate projections |
| `GET /v1/ingestion-runs` | the latest fetches and how they went |

## Tests

```bash
pytest                                   # parsers, units, blending
TEST_DATABASE_URL=postgresql://... pytest # plus the database and the API (wipes that database)
ruff check .
```

CI (`.github/workflows/backend.yml`) runs both against TimescaleDB.

## Schedule

Ingestion is a command, so any scheduler can run it: cron, a Render or Fly cron job, or GitHub Actions. A sensible start:

| Command | How often |
| --- | --- |
| `weather-backend ingest forecast` | every hour (MET Norway and NWS update hourly; Open-Meteo's free tier allows 10,000 calls a day) |
| `weather-backend ingest history --start <7 days ago> --end <5 days ago>` | daily (ERA5 lags about 5 days) |
| `weather-backend ingest climate ...` | once per place: projections don't change |

## What's next

Rough order, each building on the last:

1. **Point the app at this API.** Move the frontend's WeatherAPI calls behind the backend so the key leaves the browser. Then rotate the key: the current one is public in the repository's history.
2. **Deploy.** The Dockerfile runs anywhere; a host with Postgres and cron (Render, Fly, Railway) fits.
3. **Keep forecast history.** Today a newer forecast replaces the older one. Keeping each run (`issued_at` in the key) lets us score each source against what really happened, and weight the blend by skill.
4. **Station observations** (`observed`): NWS stations, METAR, Meteostat. Needed for scoring forecasts.
5. **Climate products.** Normals (1991 to 2020) from ERA5, anomalies ("3 °C warmer than usual"), and several climate models side by side.
6. **TimescaleDB extras.** Continuous aggregates for daily and monthly rollups, compression and retention policies.
7. **Caching and API keys** once others use the API: response caching, rate limits, keys per client.
8. **Respect source caching rules.** MET Norway asks clients to honour `Expires` and send `If-Modified-Since`.

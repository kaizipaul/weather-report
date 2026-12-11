import json
import os
from pathlib import Path

import psycopg
import pytest

from weather_backend.db import Store, migrate

FIXTURES = Path(__file__).parent / "fixtures"
TEST_DB = os.environ.get("TEST_DATABASE_URL")


def load(name: str) -> dict:
    return json.loads((FIXTURES / name).read_text())


@pytest.fixture
async def store():
    """A Store on a freshly migrated, empty database. Needs TEST_DATABASE_URL."""
    if not TEST_DB:
        pytest.skip("set TEST_DATABASE_URL to run database tests")
    async with await psycopg.AsyncConnection.connect(TEST_DB, autocommit=True) as conn:
        await conn.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
    async with await psycopg.AsyncConnection.connect(TEST_DB) as conn:
        await migrate(conn)
    s = await Store.open(TEST_DB, min_size=1, max_size=4)
    yield s
    await s.close()

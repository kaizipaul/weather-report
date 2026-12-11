from datetime import UTC, datetime, timedelta

from weather_backend.models import Kind, Period, WeatherRecord
from weather_backend.processing.blend import blend

T = datetime(2026, 12, 11, 12, tzinfo=UTC)


def rec(source, time=T, **values):
    return WeatherRecord(source=source, kind=Kind.FORECAST, time=time, **values)


def test_median_resists_one_outlier():
    hours = blend([
        rec("a", temperature_c=10), rec("b", temperature_c=11), rec("c", temperature_c=30),
    ])
    assert hours[0].temperature_c == 11
    assert hours[0].spread["temperature_c"] == 20
    assert hours[0].sources == ["a", "b", "c"]


def test_wind_direction_wraps_around_north():
    hours = blend([rec("a", wind_dir_deg=350), rec("b", wind_dir_deg=10)])
    assert hours[0].wind_dir_deg in (0.0, 360.0)


def test_condition_majority_then_severity():
    assert blend([rec("a", condition=2), rec("b", condition=2), rec("c", condition=95)])[0].condition == 2
    assert blend([rec("a", condition=2), rec("b", condition=63)])[0].condition == 63


def test_groups_by_hour_and_ignores_other_kinds():
    later = T + timedelta(hours=1)
    hours = blend([
        rec("a", temperature_c=1), rec("a", time=later, temperature_c=2),
        WeatherRecord(source="x", kind=Kind.REANALYSIS, time=T, temperature_c=99),
        WeatherRecord(source="y", kind=Kind.FORECAST, period=Period.DAY, time=T, temperature_c=99),
    ])
    assert [h.time for h in hours] == [T, later]
    assert hours[0].temperature_c == 1
    assert hours[0].spread == {}  # one source: nothing to disagree with


def test_missing_values_are_skipped():
    hours = blend([rec("a", temperature_c=5), rec("b", humidity_pct=80)])
    assert hours[0].temperature_c == 5
    assert hours[0].humidity_pct == 80
    assert hours[0].uv_index is None

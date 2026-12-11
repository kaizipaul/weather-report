"""One forecast out of many: the consensus of every source, hour by hour.

Like asking several forecasters and going with the middle answer: the median
ignores one source being way off, and the spread says how much they disagree.
"""

import math
from collections import Counter, defaultdict
from statistics import median

from ..models import VARIABLES, BlendedRecord, Kind, Period, WeatherRecord

# how much a source's spread matters is only meaningful for these
SPREAD_VARIABLES = ("temperature_c", "precip_prob_pct", "wind_speed_kph", "precip_mm")


def _circular_mean(degrees: list[float]) -> float:
    # the average of 350° and 10° is 0°, not 180°
    x = sum(math.cos(math.radians(d)) for d in degrees)
    y = sum(math.sin(math.radians(d)) for d in degrees)
    return round(math.degrees(math.atan2(y, x)) % 360, 1)


def _condition(codes: list[int]) -> int:
    # the most common; on a tie, the more severe (higher WMO codes are worse weather)
    counts = Counter(codes)
    top = max(counts.values())
    return max(code for code, n in counts.items() if n == top)


def blend(records: list[WeatherRecord]) -> list[BlendedRecord]:
    by_hour: dict = defaultdict(list)
    for record in records:
        if record.kind == Kind.FORECAST and record.period == Period.HOUR:
            by_hour[record.time].append(record)

    blended = []
    for time in sorted(by_hour):
        group = by_hour[time]
        values: dict = {}
        spread: dict[str, float] = {}
        for var in VARIABLES:
            present = [getattr(r, var) for r in group if getattr(r, var) is not None]
            if not present:
                continue
            if var == "wind_dir_deg":
                values[var] = _circular_mean(present)
            else:
                values[var] = round(median(present), 2)
            if var in SPREAD_VARIABLES and len(present) > 1:
                spread[var] = round(max(present) - min(present), 2)
        codes = [r.condition for r in group if r.condition is not None]
        blended.append(BlendedRecord(
            source="blend",
            kind=Kind.FORECAST,
            time=time,
            sources=sorted({r.source for r in group}),
            spread=spread,
            condition=_condition(codes) if codes else None,
            **values,
        ))
    return blended

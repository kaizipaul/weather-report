import re

COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
           "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]


def f_to_c(f: float | None) -> float | None:
    return None if f is None else round((f - 32) * 5 / 9, 2)


def ms_to_kph(ms: float | None) -> float | None:
    return None if ms is None else round(ms * 3.6, 2)


def mph_to_kph(mph: float | None) -> float | None:
    return None if mph is None else round(mph * 1.609344, 2)


def m_to_km(m: float | None) -> float | None:
    return None if m is None else round(m / 1000, 3)


def compass_to_deg(point: str | None) -> float | None:
    if not point or point.upper() not in COMPASS:
        return None
    return COMPASS.index(point.upper()) * 22.5


def parse_mph_range(text: str | None) -> float | None:
    """'6 mph' -> 6, '5 to 10 mph' -> 7.5 (the middle), as km/h."""
    if not text:
        return None
    numbers = [float(n) for n in re.findall(r"\d+(?:\.\d+)?", text)]
    if not numbers:
        return None
    return mph_to_kph(sum(numbers) / len(numbers))

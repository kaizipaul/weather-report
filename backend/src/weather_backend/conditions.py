"""Every source names the weather its own way; we store WMO 4677 codes.

0 clear · 1 mainly clear · 2 partly cloudy · 3 overcast · 45/48 fog
51-57 drizzle · 61-67 rain · 68/69 rain and snow · 71-77 snow · 79 ice pellets
80-82 rain showers · 83/84 rain and snow showers · 85/86 snow showers
95 thunderstorm · 96/99 thunderstorm with hail
"""

# WeatherAPI.com condition codes: https://www.weatherapi.com/docs/weather_conditions.json
WEATHERAPI_TO_WMO: dict[int, int] = {
    1000: 0, 1003: 2, 1006: 3, 1009: 3, 1030: 45, 1063: 80, 1066: 85, 1069: 83,
    1072: 56, 1087: 95, 1114: 73, 1117: 75, 1135: 45, 1147: 48, 1150: 51, 1153: 53,
    1168: 56, 1171: 57, 1180: 61, 1183: 61, 1186: 63, 1189: 63, 1192: 65, 1195: 65,
    1198: 66, 1201: 67, 1204: 68, 1207: 69, 1210: 71, 1213: 71, 1216: 73, 1219: 73,
    1222: 75, 1225: 75, 1237: 79, 1240: 80, 1243: 81, 1246: 82, 1249: 83, 1252: 84,
    1255: 85, 1258: 86, 1261: 79, 1264: 79, 1273: 95, 1276: 95, 1279: 95, 1282: 95,
}

# MET Norway symbol codes, without their _day / _night / _polartwilight ending:
# https://api.met.no/weatherapi/weathericon/2.0/documentation
MET_NORWAY_TO_WMO: dict[str, int] = {
    "clearsky": 0, "fair": 1, "partlycloudy": 2, "cloudy": 3, "fog": 45,
    "lightrain": 61, "rain": 63, "heavyrain": 65,
    "lightrainshowers": 80, "rainshowers": 81, "heavyrainshowers": 82,
    "lightsleet": 68, "sleet": 69, "heavysleet": 69,
    "lightsleetshowers": 83, "sleetshowers": 84, "heavysleetshowers": 84,
    "lightsnow": 71, "snow": 73, "heavysnow": 75,
    "lightsnowshowers": 85, "snowshowers": 85, "heavysnowshowers": 86,
}

# api.weather.gov icon names: https://api.weather.gov/icons
NWS_TO_WMO: dict[str, int] = {
    "skc": 0, "few": 1, "sct": 2, "bkn": 2, "ovc": 3, "fog": 45,
    "rain": 63, "rain_showers": 80, "rain_showers_hi": 80,
    "tsra": 95, "tsra_sct": 95, "tsra_hi": 95,
    "snow": 73, "blizzard": 75, "rain_snow": 68, "rain_sleet": 68,
    "snow_sleet": 79, "sleet": 79, "fzra": 66, "rain_fzra": 66, "snow_fzra": 66,
}


def from_weatherapi(code: int | None) -> int | None:
    return WEATHERAPI_TO_WMO.get(code) if code is not None else None


def from_met_norway(symbol: str | None) -> int | None:
    if not symbol:
        return None
    base = symbol.split("_")[0]
    if "thunder" in base:
        return 95
    return MET_NORWAY_TO_WMO.get(base)


def from_nws_icon(url: str | None) -> int | None:
    """'https://api.weather.gov/icons/land/day/rain,40/tsra,60?size=small' -> 63."""
    if not url:
        return None
    path = url.split("?")[0].split("/")
    try:
        first = path[path.index("land") + 2] if "land" in path else path[-1]
    except IndexError:
        return None
    name = first.split(",")[0].removeprefix("wind_")
    return NWS_TO_WMO.get(name)

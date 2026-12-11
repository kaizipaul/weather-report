"""The registry of data sources. Add a source: write a module, then list it here."""

from .base import Source, SourceUnavailable
from .met_norway import MetNorway
from .nws import Nws
from .open_meteo import OpenMeteoArchive, OpenMeteoClimate, OpenMeteoForecast
from .weatherapi import WeatherApi

FORECAST_SOURCES: list[Source] = [OpenMeteoForecast(), MetNorway(), Nws(), WeatherApi()]
HISTORY_SOURCES: list[Source] = [OpenMeteoArchive()]
CLIMATE_SOURCES: list[Source] = [OpenMeteoClimate()]

ALL_SOURCES: dict[str, Source] = {
    s.id: s for s in [*FORECAST_SOURCES, *HISTORY_SOURCES, *CLIMATE_SOURCES]
}

__all__ = [
    "ALL_SOURCES", "CLIMATE_SOURCES", "FORECAST_SOURCES", "HISTORY_SOURCES",
    "Source", "SourceUnavailable",
]

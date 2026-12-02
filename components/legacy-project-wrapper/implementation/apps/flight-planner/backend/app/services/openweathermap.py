"""Compatibility surface backed by the common Aviation weather SDK."""

from app.utils.paths import add_package_path

add_package_path("shared-sdk/python")

from aviation.weather.openweathermap import (
    OpenWeatherMapError,
    get_current_weather as _get_current_weather,
    httpx,
    to_weather_data,
)

__all__ = ["OpenWeatherMapError", "get_current_weather", "httpx", "to_weather_data"]


def get_current_weather(*, lat: float, lon: float, api_key: str | None = None):
    """Use Planner's compiled credential namespace for every actual provider call."""
    return _get_current_weather(lat=lat, lon=lon, api_key=api_key, service_id="flight-planner")

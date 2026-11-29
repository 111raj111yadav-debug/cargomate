"""Google places/geocode service wrappers."""

from __future__ import annotations

from typing import Any, Dict, Optional

from app.legacy import server_impl as legacy

_google_maps_geocode = legacy._google_maps_geocode
_geocode_india_with_fallback_hints = legacy._geocode_india_with_fallback_hints


async def google_maps_geocode(address_text: Optional[str]) -> Optional[Dict[str, float]]:
    return await _google_maps_geocode(address_text)


async def geocode_india_with_fallback_hints(
    address_text: Optional[str],
    city: Optional[str] = None,
    state: Optional[str] = None,
    pincode: Optional[str] = None,
) -> Optional[Dict[str, float]]:
    return await _geocode_india_with_fallback_hints(
        address_text=address_text,
        city=city,
        state=state,
        pincode=pincode,
    )


async def autocomplete_proxy(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return await legacy.proxy_google_places_autocomplete(*args, **kwargs)


async def place_details_proxy(*args: Any, **kwargs: Any) -> Dict[str, Any]:
    return await legacy.proxy_google_place_details(*args, **kwargs)


__all__ = [
    "_geocode_india_with_fallback_hints",
    "_google_maps_geocode",
    "autocomplete_proxy",
    "geocode_india_with_fallback_hints",
    "google_maps_geocode",
    "place_details_proxy",
]


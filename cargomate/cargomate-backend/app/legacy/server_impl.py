import os
import math
import base64
import json
import re
import asyncio
import logging
from io import BytesIO
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Set

import bcrypt
import httpx
import motor.motor_asyncio
import socketio
from bson import ObjectId
from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import Response, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pymongo import ReturnDocument, UpdateOne
from pymongo.errors import DuplicateKeyError, OperationFailure
from app.api.dependencies.auth import (
    _require_admin_payload,
    _require_agency_payload,
    _require_authenticated_payload,
    _require_customer_payload,
)
from app.core.config import (
    ADMIN_DISPLAY_NAME,
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    CORS_ORIGINS,
    CORS_ORIGINS_ENV,
    GOOGLE_MAPS_API_KEY,
    MAPS_PROXY_TIMEOUT_SECONDS,
    MONGO_URI,
    PICKUP_MATCH_RADIUS_KM,
    PROFILE_DOCUMENT_BUCKET,
    SOCKET_IO_PATH,
    TRACKING_BASE_URL,
    TRACKING_DRIVER_SCOPE,
    TRACKING_DWELL_SECONDS,
    TRACKING_MIN_DISTANCE_METERS,
    TRACKING_OFFLINE_GRACE_SECONDS,
    TRACKING_PICKUP_ARRIVED_METERS,
    TRACKING_PICKUP_NEAR_METERS,
    TRACKING_RATE_LIMIT_SECONDS,
    TRACKING_STAGE_COMPLETED,
    TRACKING_STAGE_DRIVER_EN_ROUTE,
    TRACKING_STAGE_IN_TRANSIT,
    TRACKING_STAGE_PENDING,
    TRACKING_STAGE_PICKUP_ARRIVED,
    TRACKING_STAGE_PICKUP_NEAR,
    TRACKING_TOKEN_EXPIRES_MINUTES,
)
from app.core.security import (
    _create_access_token,
    _create_expiring_token,
    _decode_access_token,
    _token_sha256,
)
from app.schemas.auth import AdminLoginModel, LoginModel, RegisterModel
from app.schemas.bookings import BookingModel, CustomerBookingRequestModel, TripModel
from app.schemas.common import DocumentUploadModel
from app.schemas.profiles import (
    AgencyProfileFormModel,
    AgencyProfileReviewModel,
    AgencyProfileSubmissionModel,
    CustomerProfileFormModel,
    CustomerProfileReviewModel,
    CustomerProfileSubmissionModel,
)
from app.schemas.tracking import TrackingLocationUpdateModel
from app.schemas.vehicles import DriverVehicleModel, DriverVehicleStatusUpdateModel, VehicleModel

logger = logging.getLogger(__name__)

app = FastAPI()
cors_origins_env = CORS_ORIGINS_ENV
cors_origins = list(CORS_ORIGINS)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins=cors_origins,
    ping_timeout=TRACKING_OFFLINE_GRACE_SECONDS,
    ping_interval=8,
)

# --------- MongoDB Connection ----------
if not MONGO_URI:
    raise RuntimeError("MONGO_URI is missing in .env")

client = None
db = None

# Collections
users_collection = None
vehicles_collection = None
trips_collection = None
bookings_collection = None
agency_profiles_collection = None
customer_profiles_collection = None
complaints_collection = None
profile_documents_bucket = None
AGENCY_PROFILE_REQUIRED_FIELDS = [
    "fullName",
    "dob",
    "mobile",
    "aadhaarNumber",
    "panNumber",
    "address",
    "city",
    "state",
    "pincode",
    "companyName",
    "ownerName",
    "companyMobile",
    "companyEmail",
    "gstNumber",
    "companyPan",
]
AGENCY_PROFILE_REQUIRED_DOCUMENTS = ["aadhaar", "pan", "gst", "companyPan"]
AGENCY_PROFILE_ALLOWED_STATUSES = {"approved", "pending", "rejected"}
AGENCY_PROFILE_DOCUMENT_KEYS = [
    "profilePhoto",
    "aadhaar",
    "pan",
    "companyLogo",
    "gst",
    "companyPan",
    "regCert",
    "tradeLicense",
]
CUSTOMER_PROFILE_ALLOWED_STATUSES = {"approved", "pending", "rejected"}
PROFILE_IMAGE_CONTENT_TYPES = {"image/png", "image/jpeg", "image/svg+xml"}
PROFILE_DOCUMENT_CONTENT_TYPES = set(PROFILE_IMAGE_CONTENT_TYPES) | {"application/pdf"}
IMAGE_ONLY_PROFILE_DOCUMENT_KEYS = {"profilePhoto", "companyLogo"}
INLINE_PROFILE_IMAGE_PREVIEW_MAX_BYTES = 1024 * 1024
CUSTOMER_PROFILE_PHOTO_TOKEN_SCOPE = "customer_profile_photo"
CUSTOMER_PROFILE_PHOTO_TOKEN_EXPIRES_MINUTES = 30
CUSTOMER_PROFILE_DOCUMENT_KEYS = [
    "profilePhoto",
    "aadhaarDocument",
    "panDocument",
    "businessDocument",
]
CUSTOMER_PROFILE_REQUIRED_FIELDS = [
    "fullName",
    "mobile",
    "email",
    "userType",
    "aadhaarNumber",
    "panNumber",
]
TRUCK_TYPE_OPTIONS = {"mini", "pickup", "14ft", "17ft", "22ft", "trailer"}
TRUCK_TYPE_ALIASES: Dict[str, str] = {
    "mini": "mini",
    "mini truck": "mini",
    "pickup": "pickup",
    "tempo": "pickup",
    "14ft": "14ft",
    "17ft": "17ft",
    "truck": "17ft",
    "22ft": "22ft",
    "container": "22ft",
    "trailer": "trailer",
}
BOOKING_STATUS_ALIASES: Dict[str, Set[str]] = {
    "pending": {"pending"},
    "assigned": {"assigned"},
    "driver_en_route": {"driver_en_route"},
    "pickup_near": {"pickup_near"},
    "pickup_arrived": {"pickup_arrived"},
    "confirmed": {"confirmed", "accepted"},
    "accepted": {"accepted", "confirmed"},
    "pickup_started": {"pickup_started"},
    "in-transit": {"in-transit", "in_transit"},
    "in_transit": {"in_transit", "in-transit"},
    "delivered": {"delivered"},
    "completed": {"completed"},
    "cancelled": {"cancelled"},
}
BOOKING_CAPACITY_RELEASE_STATUSES = {"cancelled", "completed", "delivered"}
COMPLAINT_ALLOWED_STATUSES = {"open", "solved"}
TRACKING_RUNTIME_STATE: Dict[str, Dict[str, Any]] = {}
TRACKING_DRIVER_SIDS: Dict[str, Set[str]] = {}
TRACKING_LAST_EMIT_AT: Dict[str, datetime] = {}
tracking_monitor_task: Optional[asyncio.Task] = None


class BookingSupportCreateModel(BaseModel):
    message: str


def _to_dict(model: BaseModel) -> Dict[str, Any]:
    if hasattr(model, "model_dump"):
        return model.model_dump()
    return model.dict()


def _clean(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None




def _to_iso(value: Any) -> Optional[str]:
    if isinstance(value, datetime):
        return value.replace(microsecond=0).isoformat() + "Z"
    return None


def _to_iso_string(value: Any) -> Optional[str]:
    if isinstance(value, str):
        return value
    return _to_iso(value)


def _to_float(value: Any) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def _to_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _to_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "y", "on"}
    return False


def _parse_date_value(value: Any) -> Optional[date]:
    cleaned = _clean(str(value or ""))
    if not cleaned:
        return None

    try:
        return datetime.fromisoformat(cleaned).date()
    except (TypeError, ValueError):
        pass

    try:
        if cleaned.endswith("Z"):
            return datetime.fromisoformat(cleaned.replace("Z", "+00:00")).date()
    except (TypeError, ValueError):
        pass

    for date_format in ("%Y-%m-%d", "%Y/%m/%d", "%d-%m-%Y"):
        try:
            return datetime.strptime(cleaned, date_format).date()
        except ValueError:
            continue
    return None


def _parse_coordinate(value: Any) -> Optional[float]:
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(parsed):
        return None
    return parsed


def _normalize_location_dict(value: Any) -> Optional[Dict[str, float]]:
    if not isinstance(value, dict):
        return None
    latitude = _parse_coordinate(value.get("lat"))
    longitude = _parse_coordinate(value.get("lng"))
    if latitude is None or longitude is None:
        return None
    return {
        "lat": round(latitude, 7),
        "lng": round(longitude, 7),
    }


def _haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    radius_m = 6371000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lng2 - lng1)
    a = (
        math.sin(delta_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return radius_m * c


def _build_google_maps_directions_url(
    pickup_location: Optional[Dict[str, float]],
    drop_location: Optional[Dict[str, float]],
    pickup_fallback: Optional[str],
    drop_fallback: Optional[str],
) -> str:
    origin_value = ""
    destination_value = ""

    if pickup_location:
        origin_value = f"{pickup_location['lat']},{pickup_location['lng']}"
    elif pickup_fallback:
        origin_value = pickup_fallback

    if drop_location:
        destination_value = f"{drop_location['lat']},{drop_location['lng']}"
    elif drop_fallback:
        destination_value = drop_fallback

    if not origin_value and not destination_value:
        return "https://www.google.com/maps"

    base_url = "https://www.google.com/maps/dir/?api=1"
    params: Dict[str, str] = {}
    if origin_value:
        params["origin"] = origin_value
    if destination_value:
        params["destination"] = destination_value
    params["travelmode"] = "driving"
    return f"{base_url}&{httpx.QueryParams(params)}"


def _google_maps_configured() -> bool:
    return bool(GOOGLE_MAPS_API_KEY)


def _google_maps_missing_key_message() -> str:
    return "Google Places service is unavailable."


def _normalize_google_location(raw_location: Any) -> Optional[Dict[str, float]]:
    if not isinstance(raw_location, dict):
        return None
    latitude = _parse_coordinate(raw_location.get("lat"))
    longitude = _parse_coordinate(raw_location.get("lng"))
    if latitude is None or longitude is None:
        return None
    if not (-90.0 <= latitude <= 90.0 and -180.0 <= longitude <= 180.0):
        return None
    return {
        "lat": round(latitude, 7),
        "lng": round(longitude, 7),
    }


async def _google_maps_geocode(address_text: Optional[str]) -> Optional[Dict[str, float]]:
    normalized_address = _clean(address_text)
    if not normalized_address or not _google_maps_configured():
        return None

    request_url = "https://maps.googleapis.com/maps/api/geocode/json"
    request_params = {
        "address": normalized_address,
        "components": "country:IN",
        "key": GOOGLE_MAPS_API_KEY,
    }

    try:
        async with httpx.AsyncClient(timeout=MAPS_PROXY_TIMEOUT_SECONDS) as client:
            response = await client.get(
                request_url,
                params=request_params,
                headers={
                    "Accept": "application/json",
                    "Accept-Language": "en",
                    "User-Agent": "CargoMate/2026 Google-Geocode",
                },
            )
    except Exception:
        return None

    if response.status_code >= 400:
        return None

    try:
        payload = response.json()
    except Exception:
        return None

    if not isinstance(payload, dict):
        return None
    if payload.get("status") != "OK":
        return None

    results = payload.get("results")
    if not isinstance(results, list) or not results:
        return None
    first_result = results[0] if isinstance(results[0], dict) else {}
    geometry = first_result.get("geometry") if isinstance(first_result.get("geometry"), dict) else {}
    location = geometry.get("location") if isinstance(geometry.get("location"), dict) else {}
    return _normalize_google_location(location)


async def _geocode_india_address(address_text: Optional[str]) -> Optional[Dict[str, float]]:
    # Kept for compatibility with existing call sites.
    return await _google_maps_geocode(address_text)


def _normalize_geocode_hint_part(value: Optional[str]) -> Optional[str]:
    cleaned = _clean(value)
    if not cleaned:
        return None
    normalized = re.sub(r"[()]", " ", cleaned)
    normalized = re.sub(r"\s+", " ", normalized).strip()
    return normalized or None


def _build_geocode_hints(
    full_address: Optional[str] = None,
    area: Optional[str] = None,
    city: Optional[str] = None,
    state: Optional[str] = None,
    pincode: Optional[str] = None,
) -> List[str]:
    normalized_full = _normalize_geocode_hint_part(full_address)
    normalized_area = _normalize_geocode_hint_part(area)
    normalized_city = _normalize_geocode_hint_part(city)
    normalized_state = _normalize_geocode_hint_part(state)
    normalized_pincode = _normalize_pincode(pincode)

    raw_candidates = [
        ", ".join(
            part
            for part in [
                normalized_full,
                normalized_area,
                normalized_city,
                normalized_state,
                normalized_pincode,
            ]
            if part
        ),
        ", ".join(
            part
            for part in [
                normalized_area,
                normalized_city,
                normalized_state,
                normalized_pincode,
            ]
            if part
        ),
        ", ".join(
            part
            for part in [normalized_city, normalized_state, normalized_pincode]
            if part
        ),
        ", ".join(
            part
            for part in [normalized_full, normalized_city, normalized_state]
            if part
        ),
        ", ".join(
            part
            for part in [normalized_city, normalized_state]
            if part
        ),
        ", ".join(
            part
            for part in [normalized_pincode, normalized_city, normalized_state]
            if part
        ),
    ]

    candidates: List[str] = []
    seen: Set[str] = set()
    for candidate in raw_candidates:
        normalized_candidate = _clean(candidate)
        if not normalized_candidate:
            continue
        candidate_key = normalized_candidate.lower()
        if candidate_key in seen:
            continue
        seen.add(candidate_key)
        candidates.append(normalized_candidate)
    return candidates


async def _geocode_india_with_fallback_hints(
    full_address: Optional[str] = None,
    area: Optional[str] = None,
    city: Optional[str] = None,
    state: Optional[str] = None,
    pincode: Optional[str] = None,
) -> Optional[Dict[str, float]]:
    hints = _build_geocode_hints(
        full_address=full_address,
        area=area,
        city=city,
        state=state,
        pincode=pincode,
    )
    for hint in hints[:6]:
        geocoded = await _google_maps_geocode(hint)
        if geocoded:
            return geocoded
    return None


def _normalize_date_string(
    value: Any,
    field_name: str,
    required: bool = False,
) -> Optional[str]:
    parsed = _parse_date_value(value)
    if parsed is None:
        if required:
            raise HTTPException(status_code=400, detail=f"{field_name} is required")
        return None
    return parsed.isoformat()


def _parse_operating_scope_values(value: Any) -> List[str]:
    raw_items: List[str] = []
    if isinstance(value, list):
        for item in value:
            if item is None:
                continue
            if isinstance(item, list):
                raw_items.extend([str(sub_item) for sub_item in item if sub_item is not None])
                continue
            raw_items.append(str(item))
    elif isinstance(value, str):
        cleaned = value.strip()
        if cleaned.startswith("[") and cleaned.endswith("]"):
            try:
                parsed = json.loads(cleaned)
            except Exception:
                parsed = []
            if isinstance(parsed, list):
                raw_items = [str(item) for item in parsed if item is not None]
        if not raw_items:
            raw_items = [cleaned]

    normalized_items: List[str] = []
    seen: Set[str] = set()
    for item in raw_items:
        cleaned_item = _clean(item)
        if not cleaned_item:
            continue

        expanded_items: List[str] = []
        if cleaned_item.startswith("[") and cleaned_item.endswith("]"):
            try:
                parsed_nested = json.loads(cleaned_item)
            except Exception:
                parsed_nested = None
            if isinstance(parsed_nested, list):
                expanded_items = [str(parsed_item) for parsed_item in parsed_nested if parsed_item is not None]
        if not expanded_items:
            expanded_items = [part.strip() for part in re.split(r"[,\n;/|]+", cleaned_item)]

        for expanded_item in expanded_items:
            normalized = _clean(expanded_item)
            if not normalized:
                continue
            lowered = normalized.lower()
            if lowered in seen:
                continue
            seen.add(lowered)
            normalized_items.append(normalized)

    return normalized_items


def _parse_operating_cities(value: Any) -> List[str]:
    return _parse_operating_scope_values(value)


def _parse_operating_states(value: Any) -> List[str]:
    return _parse_operating_scope_values(value)


def _normalize_match_value(value: Any) -> str:
    cleaned = _clean(str(value or "").lower())
    return cleaned or ""


def _normalize_match_set(values: List[str]) -> Set[str]:
    normalized: Set[str] = set()
    for value in values:
        normalized_value = _normalize_match_value(value)
        if normalized_value:
            normalized.add(normalized_value)
    return normalized


def _haversine_distance_km(
    lat1: Optional[float],
    lng1: Optional[float],
    lat2: Optional[float],
    lng2: Optional[float],
) -> Optional[float]:
    if None in {lat1, lng1, lat2, lng2}:
        return None
    if not (-90.0 <= lat1 <= 90.0 and -180.0 <= lng1 <= 180.0):
        return None
    if not (-90.0 <= lat2 <= 90.0 and -180.0 <= lng2 <= 180.0):
        return None

    lat1_rad = math.radians(lat1)
    lat2_rad = math.radians(lat2)
    delta_lat = math.radians(lat2 - lat1)
    delta_lng = math.radians(lng2 - lng1)

    sin_lat = math.sin(delta_lat / 2.0)
    sin_lng = math.sin(delta_lng / 2.0)
    a = sin_lat * sin_lat + math.cos(lat1_rad) * math.cos(lat2_rad) * sin_lng * sin_lng
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(1.0 - a, 0.0)))
    return 6371.0 * c


def _build_pickup_match_context(
    pickup_city: Optional[str] = None,
    pickup_state: Optional[str] = None,
    pickup_lat: Any = None,
    pickup_lng: Any = None,
) -> Dict[str, Any]:
    parsed_lat = _parse_coordinate(pickup_lat)
    parsed_lng = _parse_coordinate(pickup_lng)
    has_coords = (
        parsed_lat is not None
        and parsed_lng is not None
        and -90.0 <= parsed_lat <= 90.0
        and -180.0 <= parsed_lng <= 180.0
    )
    return {
        "pickupCity": _normalize_match_value(pickup_city),
        "pickupState": _normalize_match_value(pickup_state),
        "pickupLat": parsed_lat if has_coords else None,
        "pickupLng": parsed_lng if has_coords else None,
    }


def matchTruckForPickup(
    truck: Dict[str, Any],
    booking: Dict[str, Any],
) -> Dict[str, Any]:
    booking_city = _normalize_match_value(booking.get("pickupCity"))
    booking_state = _normalize_match_value(booking.get("pickupState"))
    booking_lat = _parse_coordinate(booking.get("pickupLat"))
    booking_lng = _parse_coordinate(booking.get("pickupLng"))

    operating_cities = _parse_operating_cities(
        truck.get("operatingCities") or truck.get("operating_cities")
    )
    if not operating_cities:
        legacy_source = _clean(str(truck.get("source") or ""))
        legacy_destination = _clean(str(truck.get("destination") or ""))
        operating_cities = [value for value in [legacy_source, legacy_destination] if value]
    normalized_city_set = _normalize_match_set(operating_cities)

    if booking_city and booking_city in normalized_city_set:
        return {"matched": True, "matchType": "CITY", "type": "CITY", "distanceKm": None}

    operating_states = _parse_operating_states(
        truck.get("operatingStates") or truck.get("operating_states")
    )
    # Backward compatibility: old records may keep states inside operatingCities.
    if not operating_states:
        operating_states = operating_cities
    normalized_state_set = _normalize_match_set(operating_states)

    if booking_state and booking_state in normalized_state_set:
        return {"matched": True, "matchType": "STATE", "type": "STATE", "distanceKm": None}

    if booking_lat is None or booking_lng is None:
        return {"matched": False, "matchType": "", "type": "", "distanceKm": None}

    truck_lat = _parse_coordinate(
        truck.get("lastKnownLat")
        if truck.get("lastKnownLat") is not None
        else truck.get("last_known_lat")
    )
    truck_lng = _parse_coordinate(
        truck.get("lastKnownLng")
        if truck.get("lastKnownLng") is not None
        else truck.get("last_known_lng")
    )
    if truck_lat is None or truck_lng is None:
        return {"matched": False, "matchType": "", "type": "", "distanceKm": None}

    distance_km = _haversine_distance_km(booking_lat, booking_lng, truck_lat, truck_lng)
    if distance_km is None:
        return {"matched": False, "matchType": "", "type": "", "distanceKm": None}
    if distance_km <= PICKUP_MATCH_RADIUS_KM:
        return {
            "matched": True,
            "matchType": "RADIUS",
            "type": "RADIUS",
            "distanceKm": round(distance_km, 2),
        }

    return {"matched": False, "matchType": "", "type": "", "distanceKm": round(distance_km, 2)}


def _extract_city_from_address(value: Optional[str]) -> Optional[str]:
    cleaned = _clean(value)
    if not cleaned:
        return None

    segments = [segment.strip() for segment in cleaned.split(",") if segment.strip()]
    if not segments:
        return cleaned

    ignored = {"india", "bharat"}
    candidates: List[str] = []
    for segment in segments:
        lowered = segment.lower()
        if lowered in ignored:
            continue
        normalized = re.sub(r"\b\d{6}\b", "", segment).strip(" -")
        normalized = _clean(normalized)
        if normalized:
            candidates.append(normalized)

    if len(candidates) >= 3:
        # Typical shape: street, locality, city, state, country.
        return candidates[-3]
    if len(candidates) >= 2:
        return candidates[-2]
    if candidates:
        return candidates[-1]
    return cleaned


def _extract_area_from_address(value: Optional[str]) -> Optional[str]:
    cleaned = _clean(value)
    if not cleaned:
        return None

    segments = [segment.strip() for segment in cleaned.split(",") if segment.strip()]
    ignored = {"india", "bharat"}
    for segment in segments:
        lowered = segment.lower()
        if lowered in ignored:
            continue
        normalized = re.sub(r"\b\d{6}\b", "", segment).strip(" -")
        normalized = _clean(normalized)
        if normalized:
            return normalized
    return None


def _extract_state_from_address(value: Optional[str]) -> Optional[str]:
    cleaned = _clean(value)
    if not cleaned:
        return None

    segments = [segment.strip() for segment in cleaned.split(",") if segment.strip()]
    ignored = {"india", "bharat"}
    candidates: List[str] = []
    for segment in segments:
        lowered = segment.lower()
        if lowered in ignored:
            continue
        normalized = re.sub(r"\b\d{6}\b", "", segment).strip(" -")
        normalized = _clean(normalized)
        if normalized:
            candidates.append(normalized)

    if len(candidates) >= 2:
        return candidates[-1]
    return None


def _extract_pincode_from_address(value: Optional[str]) -> Optional[str]:
    cleaned = _clean(value)
    if not cleaned:
        return None
    matched = re.search(r"\b(\d{6})\b", cleaned)
    if not matched:
        return None
    return matched.group(1)


def _normalize_pincode(value: Optional[Any]) -> Optional[str]:
    cleaned = _clean(str(value or ""))
    if not cleaned:
        return None
    digits = "".join(ch for ch in cleaned if ch.isdigit())
    if len(digits) < 6:
        return None
    return digits[:6]


def _vehicle_supports_pickup_location(
    vehicle: Dict[str, Any],
    pickup_full_address: Optional[str],
    pickup_city: Optional[str] = None,
    pickup_area: Optional[str] = None,
) -> bool:
    pickup_text = _clean((pickup_full_address or "").lower()) or ""
    explicit_city = _clean((pickup_city or "").lower()) or ""
    explicit_area = _clean((pickup_area or "").lower()) or ""
    candidate_text = " ".join(part for part in [explicit_area, explicit_city, pickup_text] if part)
    if not candidate_text:
        return True

    operating_cities = _parse_operating_cities(
        vehicle.get("operatingCities") or vehicle.get("operating_cities")
    )
    if operating_cities:
        for city in operating_cities:
            normalized_city = city.lower()
            if normalized_city and (
                normalized_city in candidate_text
                or candidate_text in normalized_city
            ):
                return True
        return False

    legacy_source = _clean(str(vehicle.get("source") or "").lower())
    if not legacy_source:
        return True
    return legacy_source in candidate_text or candidate_text in legacy_source


def _vehicle_is_available_for_pickup_date(
    vehicle: Dict[str, Any],
    pickup_date: Optional[str],
) -> bool:
    parsed_pickup_date = _parse_date_value(pickup_date)
    if not parsed_pickup_date:
        return True

    available_from = _parse_date_value(
        vehicle.get("availableFromDate")
        or vehicle.get("available_from_date")
        or vehicle.get("date")
    )
    available_until = _parse_date_value(
        vehicle.get("availableUntilDate")
        or vehicle.get("available_until_date")
    )

    if available_from and parsed_pickup_date < available_from:
        return False
    if available_until and parsed_pickup_date > available_until:
        return False
    return True


def _booking_status_query(normalized_status: str) -> Dict[str, Any]:
    status_values = BOOKING_STATUS_ALIASES.get(normalized_status, {normalized_status})
    if len(status_values) == 1:
        return {"status": next(iter(status_values))}
    return {"status": {"$in": sorted(status_values)}}


def _normalize_vehicle_status(value: Any) -> str:
    normalized = _clean(str(value or "").lower()) or ""
    if normalized in {"active", "unavailable", "cancelled"}:
        return normalized
    return "active"


def _vehicle_has_bookable_capacity(vehicle: Dict[str, Any], requested_weight: int = 0) -> bool:
    status = _normalize_vehicle_status(vehicle.get("status"))
    if status == "cancelled":
        return False
    available_space = max(_to_int(vehicle.get("availableSpace"), 0), 0)
    if requested_weight > 0:
        return available_space >= requested_weight
    return available_space > 0


async def _reconcile_vehicle_capacity_status(vehicles: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    if not vehicles:
        return vehicles

    vehicle_ids: Set[str] = set()
    vehicle_object_ids: List[ObjectId] = []
    for vehicle in vehicles:
        vehicle_object_id = vehicle.get("_id")
        if isinstance(vehicle_object_id, ObjectId):
            vehicle_ids.add(str(vehicle_object_id))
            vehicle_object_ids.append(vehicle_object_id)
            continue
        normalized_vehicle_id = _clean(str(vehicle.get("id") or ""))
        if not normalized_vehicle_id:
            continue
        vehicle_ids.add(normalized_vehicle_id)
        parsed_vehicle_object_id = _safe_object_id(normalized_vehicle_id)
        if parsed_vehicle_object_id is not None:
            vehicle_object_ids.append(parsed_vehicle_object_id)

    if not vehicle_ids:
        return vehicles

    booking_query: Dict[str, Any] = {
        "status": {"$nin": sorted(BOOKING_CAPACITY_RELEASE_STATUSES)},
        "$or": [{"vehicleId": {"$in": list(vehicle_ids)}}],
    }
    if vehicle_object_ids:
        booking_query["$or"].append({"vehicleId": {"$in": vehicle_object_ids}})

    reserved_capacity_map: Dict[str, int] = {}
    booking_cursor = bookings_collection.find(booking_query, {"vehicleId": 1, "cargoWeight": 1})
    async for booking in booking_cursor:
        booking_vehicle_id = _clean(str(booking.get("vehicleId") or ""))
        if not booking_vehicle_id or booking_vehicle_id not in vehicle_ids:
            continue
        cargo_weight = max(_to_int(booking.get("cargoWeight"), 0), 0)
        reserved_capacity_map[booking_vehicle_id] = reserved_capacity_map.get(booking_vehicle_id, 0) + cargo_weight

    now = datetime.utcnow()
    write_operations: List[UpdateOne] = []
    for vehicle in vehicles:
        vehicle_object_id = vehicle.get("_id")
        normalized_vehicle_id = ""
        if isinstance(vehicle_object_id, ObjectId):
            normalized_vehicle_id = str(vehicle_object_id)
        else:
            normalized_vehicle_id = _clean(str(vehicle.get("id") or "")) or ""

        load_capacity = max(_to_int(vehicle.get("loadCapacity"), 0), 0)
        reserved_capacity = max(reserved_capacity_map.get(normalized_vehicle_id, 0), 0)
        expected_available_space = max(load_capacity - reserved_capacity, 0)
        expected_status = (
            "active" if expected_available_space > 0 else "unavailable"
        )

        current_available_space = max(_to_int(vehicle.get("availableSpace"), 0), 0)
        current_status = _normalize_vehicle_status(vehicle.get("status"))
        if current_status == "cancelled":
            expected_status = "cancelled"

        if (
            current_available_space == expected_available_space
            and current_status == expected_status
        ):
            continue

        vehicle["availableSpace"] = expected_available_space
        vehicle["status"] = expected_status
        vehicle["updatedAt"] = now

        if isinstance(vehicle_object_id, ObjectId):
            write_operations.append(
                UpdateOne(
                    {"_id": vehicle_object_id},
                    {
                        "$set": {
                            "availableSpace": expected_available_space,
                            "status": expected_status,
                            "updatedAt": now,
                        }
                    },
                )
            )

    if write_operations:
        try:
            await vehicles_collection.bulk_write(write_operations, ordered=False)
        except Exception as exc:
            logger.warning("Vehicle capacity reconciliation bulk_write failed: %s", exc)

    return vehicles


async def _reconcile_all_vehicle_capacity_status(batch_size: int = 500) -> None:
    normalized_batch_size = max(_to_int(batch_size, 500), 1)
    last_id: Optional[ObjectId] = None

    while True:
        query: Dict[str, Any] = {}
        if isinstance(last_id, ObjectId):
            query["_id"] = {"$gt": last_id}

        cursor = vehicles_collection.find(query).sort("_id", 1).limit(normalized_batch_size)
        batch = await cursor.to_list(length=normalized_batch_size)
        if not batch:
            break

        await _reconcile_vehicle_capacity_status(batch)
        last_item_id = batch[-1].get("_id")
        if not isinstance(last_item_id, ObjectId):
            break
        last_id = last_item_id


def _normalize_verification_status(value: Any) -> Optional[str]:
    if value is None:
        return None

    normalized = _clean(str(value).lower())
    if normalized in AGENCY_PROFILE_ALLOWED_STATUSES:
        return normalized
    return None


def _normalize_customer_verification_status(value: Any) -> Optional[str]:
    if value is None:
        return None

    normalized = _clean(str(value).lower())
    if normalized in CUSTOMER_PROFILE_ALLOWED_STATUSES:
        return normalized
    return None


def _normalize_account_role(value: Any) -> str:
    normalized = _clean(str(value or "").lower()) or "user"
    return "agency" if normalized == "driver" else normalized


def _is_agency_role(value: Any) -> bool:
    return _normalize_account_role(value) == "agency"


def _to_initials(name: Optional[str]) -> str:
    cleaned_name = _clean(name) or ""
    parts = [part for part in cleaned_name.split(" ") if part]
    if not parts:
        return "NA"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return f"{parts[0][0]}{parts[1][0]}".upper()


def _time_ago(value: Optional[datetime]) -> str:
    if not isinstance(value, datetime):
        return "unknown"

    now = datetime.utcnow()
    diff_seconds = max(int((now - value).total_seconds()), 0)

    if diff_seconds < 60:
        return "just now"

    minutes = diff_seconds // 60
    if minutes < 60:
        return f"{minutes} min ago"

    hours = minutes // 60
    if hours < 24:
        suffix = "hour" if hours == 1 else "hours"
        return f"{hours} {suffix} ago"

    days = hours // 24
    if days < 7:
        suffix = "day" if days == 1 else "days"
        return f"{days} {suffix} ago"

    return value.strftime("%Y-%m-%d")


def _last_n_month_windows(months: int = 6) -> List[Dict[str, datetime]]:
    now = datetime.utcnow()
    windows: List[Dict[str, datetime]] = []

    year = now.year
    month = now.month

    for offset in range(months - 1, -1, -1):
        window_month = month - offset
        window_year = year

        while window_month <= 0:
            window_month += 12
            window_year -= 1

        start = datetime(window_year, window_month, 1)
        if window_month == 12:
            end = datetime(window_year + 1, 1, 1)
        else:
            end = datetime(window_year, window_month + 1, 1)

        windows.append({"start": start, "end": end})

    return windows


def _percent_change(current: float, previous: float) -> Dict[str, Any]:
    if previous <= 0:
        if current > 0:
            return {"trend": "up", "change": 100.0}
        return {"trend": "up", "change": 0.0}

    delta = ((current - previous) / previous) * 100.0
    return {
        "trend": "up" if delta >= 0 else "down",
        "change": round(abs(delta), 1),
    }


def _get_tracking_state(trip_id: str) -> Dict[str, Any]:
    state = TRACKING_RUNTIME_STATE.get(trip_id)
    if state is None:
        state = {
            "nearSince": None,
            "arrivedSince": None,
            "emittedStages": set(),
        }
        TRACKING_RUNTIME_STATE[trip_id] = state
    return state


def _resolve_pickup_stage_events(trip_id: str, distance_meters: Optional[float]) -> List[str]:
    if distance_meters is None:
        return []

    now = datetime.utcnow()
    state = _get_tracking_state(trip_id)
    emitted_stages = state.get("emittedStages", set())
    if not isinstance(emitted_stages, set):
        emitted_stages = set()
        state["emittedStages"] = emitted_stages

    emitted_events: List[str] = []

    if distance_meters <= TRACKING_PICKUP_NEAR_METERS:
        if TRACKING_STAGE_PICKUP_NEAR not in emitted_stages:
            near_since = state.get("nearSince")
            if not isinstance(near_since, datetime):
                state["nearSince"] = now
            elif (now - near_since).total_seconds() >= TRACKING_DWELL_SECONDS:
                emitted_stages.add(TRACKING_STAGE_PICKUP_NEAR)
                emitted_events.append(TRACKING_STAGE_PICKUP_NEAR)
                state["nearSince"] = None
    else:
        state["nearSince"] = None

    if distance_meters <= TRACKING_PICKUP_ARRIVED_METERS:
        if TRACKING_STAGE_PICKUP_ARRIVED not in emitted_stages:
            arrived_since = state.get("arrivedSince")
            if not isinstance(arrived_since, datetime):
                state["arrivedSince"] = now
            elif (now - arrived_since).total_seconds() >= TRACKING_DWELL_SECONDS:
                if TRACKING_STAGE_PICKUP_NEAR not in emitted_stages:
                    emitted_stages.add(TRACKING_STAGE_PICKUP_NEAR)
                    emitted_events.append(TRACKING_STAGE_PICKUP_NEAR)
                emitted_stages.add(TRACKING_STAGE_PICKUP_ARRIVED)
                emitted_events.append(TRACKING_STAGE_PICKUP_ARRIVED)
                state["arrivedSince"] = None
    else:
        state["arrivedSince"] = None

    return emitted_events


def _safe_object_id(value: str) -> Optional[ObjectId]:
    try:
        return ObjectId(value)
    except Exception:
        return None


def _parse_object_id(value: str, field_name: str) -> ObjectId:
    parsed_id = _safe_object_id(value)
    if parsed_id is None:
        raise HTTPException(status_code=400, detail=f"Invalid {field_name}")
    return parsed_id


def _extract_tracking_locations(booking: Dict[str, Any]) -> Dict[str, Optional[Dict[str, float]]]:
    tracking_obj = booking.get("tracking") if isinstance(booking.get("tracking"), dict) else {}
    pickup_location = _normalize_location_dict(tracking_obj.get("pickupLocation"))
    drop_location = _normalize_location_dict(tracking_obj.get("dropLocation"))
    last_location = _normalize_location_dict(tracking_obj.get("lastLocation"))

    if pickup_location is None:
        pickup_location = _normalize_location_dict(booking.get("pickup_location"))
    if drop_location is None:
        drop_location = _normalize_location_dict(booking.get("drop_location"))

    return {
        "pickup": pickup_location,
        "drop": drop_location,
        "last": last_location,
    }


def _get_tracking_stage(booking: Dict[str, Any]) -> str:
    tracking_obj = booking.get("tracking") if isinstance(booking.get("tracking"), dict) else {}
    stage = _clean(str(tracking_obj.get("stage") or ""))
    if stage:
        return stage
    status = _clean(str(booking.get("status") or "").lower()) or ""
    if status in {"pending"}:
        return TRACKING_STAGE_PENDING
    if status in {"completed", "delivered"}:
        return TRACKING_STAGE_COMPLETED
    if status in {"in_transit", "in-transit"}:
        return TRACKING_STAGE_IN_TRANSIT
    return TRACKING_STAGE_DRIVER_EN_ROUTE


def _build_tracking_snapshot(booking: Dict[str, Any]) -> Dict[str, Any]:
    tracking_obj = booking.get("tracking") if isinstance(booking.get("tracking"), dict) else {}
    points = _extract_tracking_locations(booking)
    pickup_fallback = _clean(booking.get("pickup_full_address")) or _clean(booking.get("fromCity"))
    drop_fallback = _clean(booking.get("drop_full_address")) or _clean(booking.get("toCity"))

    return {
        "tripId": str(booking.get("_id")),
        "status": booking.get("status"),
        "stage": _get_tracking_stage(booking),
        "isOnline": _to_bool(tracking_obj.get("isOnline")),
        "lastSeenAt": tracking_obj.get("lastSeenAt"),
        "pickup": points["pickup"],
        "drop": points["drop"],
        "lastLocation": points["last"],
        "googleMapsUrl": _build_google_maps_directions_url(
            points["pickup"],
            points["drop"],
            pickup_fallback,
            drop_fallback,
        ),
    }


async def _ensure_tracking_locations(booking: Dict[str, Any]) -> Dict[str, Any]:
    booking_id = booking.get("_id")
    if not isinstance(booking_id, ObjectId):
        return booking

    if not _google_maps_configured():
        # Address-only mode: do not attempt coordinate geocoding when Google API key is absent.
        return booking

    points = _extract_tracking_locations(booking)
    updates: Dict[str, Any] = {}

    if points["pickup"] is None:
        geocoded_pickup = await _geocode_india_with_fallback_hints(
            full_address=_clean(booking.get("pickup_full_address")),
            area=_clean(booking.get("pickup_area")),
            city=_clean(booking.get("pickup_city")),
            state=_clean(booking.get("pickup_state")),
            pincode=_clean(booking.get("pickup_pincode")),
        )
        if geocoded_pickup:
            updates["pickup_location"] = geocoded_pickup
            updates["tracking.pickupLocation"] = geocoded_pickup
            booking["pickup_location"] = geocoded_pickup
            tracking_obj = booking.get("tracking") if isinstance(booking.get("tracking"), dict) else {}
            if not isinstance(tracking_obj, dict):
                tracking_obj = {}
                booking["tracking"] = tracking_obj
            tracking_obj["pickupLocation"] = geocoded_pickup

    if points["drop"] is None:
        geocoded_drop = await _geocode_india_with_fallback_hints(
            full_address=_clean(booking.get("drop_full_address")),
            area=_clean(booking.get("drop_area")),
            city=_clean(booking.get("drop_city")),
            state=_clean(booking.get("drop_state")),
            pincode=_clean(booking.get("drop_pincode")),
        )
        if geocoded_drop:
            updates["drop_location"] = geocoded_drop
            updates["tracking.dropLocation"] = geocoded_drop
            booking["drop_location"] = geocoded_drop
            tracking_obj = booking.get("tracking") if isinstance(booking.get("tracking"), dict) else {}
            if not isinstance(tracking_obj, dict):
                tracking_obj = {}
                booking["tracking"] = tracking_obj
            tracking_obj["dropLocation"] = geocoded_drop

    if updates:
        updates["updatedAt"] = datetime.utcnow().replace(microsecond=0).isoformat() + "Z"
        await bookings_collection.update_one({"_id": booking_id}, {"$set": updates})

    return booking


def _is_trip_access_allowed_for_payload(booking: Dict[str, Any], payload: Dict[str, Any]) -> bool:
    role = _normalize_account_role(payload.get("role"))
    user_id = str(payload.get("sub") or "")
    if not user_id:
        return False
    if role == "admin":
        return True
    if role == "agency" and str(booking.get("driverUserId") or "") == user_id:
        return True
    if role == "customer" and str(booking.get("customerUserId") or "") == user_id:
        return True
    return False


def _clean_optional_text(value: Any) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, str):
        return _clean(value)
    try:
        return _clean(str(value))
    except Exception:
        return None


def _normalize_content_type(value: Any) -> Optional[str]:
    normalized = _clean_optional_text(value)
    if not normalized:
        return None

    cleaned = _clean(normalized.lower())
    if not cleaned:
        return None

    # Ignore content-type parameters and keep only mime type.
    base_type = _clean(cleaned.split(";", 1)[0])
    if not base_type or "/" not in base_type:
        return None

    if base_type == "image/jpg":
        return "image/jpeg"
    return base_type


def _extract_document_file_id(document: Optional[Dict[str, Any]]) -> Optional[str]:
    if not isinstance(document, dict):
        return None

    raw_value = document.get("fileId")
    if raw_value is None:
        return None

    if isinstance(raw_value, ObjectId):
        return str(raw_value)

    cleaned = _clean(str(raw_value))
    if not cleaned:
        return None

    if _safe_object_id(cleaned) is None:
        return None
    return cleaned


def _agency_metadata_matches(
    metadata: Dict[str, Any],
    driver_user_id: str,
    driver_email: Optional[str],
) -> bool:
    if not isinstance(metadata, dict):
        return False

    profile_kind = _clean(str(metadata.get("profileKind") or "").lower())
    if profile_kind and profile_kind not in {"agency", "driver"}:
        return False

    metadata_user_id = _clean(str(metadata.get("userId") or ""))
    metadata_email = _clean(str(metadata.get("userEmail") or "").lower())
    normalized_email = _clean(driver_email.lower() if driver_email else None)

    if metadata_user_id and str(metadata_user_id) == str(driver_user_id):
        return True
    if metadata_email and normalized_email and metadata_email == normalized_email:
        return True
    return False


def _customer_metadata_matches(
    metadata: Dict[str, Any],
    customer_user_id: str,
    customer_email: Optional[str],
) -> bool:
    if not isinstance(metadata, dict):
        return False

    profile_kind = _clean(str(metadata.get("profileKind") or "").lower())
    if profile_kind and profile_kind != "customer":
        return False

    metadata_user_id = _clean(str(metadata.get("userId") or ""))
    metadata_email = _clean(str(metadata.get("userEmail") or "").lower())
    normalized_email = _clean(customer_email.lower() if customer_email else None)

    if metadata_user_id and str(metadata_user_id) == str(customer_user_id):
        return True
    if metadata_email and normalized_email and metadata_email == normalized_email:
        return True
    return False


async def _find_latest_agency_document_file_id(
    document_key: str,
    driver_user_id: str,
    driver_email: Optional[str],
) -> Optional[str]:
    if db is None:
        return None

    normalized_email = _clean(driver_email.lower() if driver_email else None)
    ownership_filters: List[Dict[str, Any]] = []
    if driver_user_id:
        ownership_filters.append({"metadata.userId": driver_user_id})
    if normalized_email:
        ownership_filters.append({"metadata.userEmail": normalized_email})
    if not ownership_filters:
        return None

    files_collection = db.get_collection(f"{PROFILE_DOCUMENT_BUCKET}.files")
    query: Dict[str, Any] = {
        "metadata.documentKey": document_key,
        "$or": ownership_filters,
    }

    file_doc = await files_collection.find_one(query, sort=[("uploadDate", -1)])
    if not file_doc:
        return None

    file_id = file_doc.get("_id")
    return str(file_id) if isinstance(file_id, ObjectId) else None


async def _find_latest_customer_document_file_id(
    document_key: str,
    customer_user_id: str,
    customer_email: Optional[str],
) -> Optional[str]:
    if db is None:
        return None

    normalized_email = _clean(customer_email.lower() if customer_email else None)
    ownership_filters: List[Dict[str, Any]] = []
    if customer_user_id:
        ownership_filters.append({"metadata.userId": customer_user_id})
    if normalized_email:
        ownership_filters.append({"metadata.userEmail": normalized_email})
    if not ownership_filters:
        return None

    files_collection = db.get_collection(f"{PROFILE_DOCUMENT_BUCKET}.files")
    query: Dict[str, Any] = {
        "metadata.documentKey": document_key,
        "$or": ownership_filters,
    }

    file_doc = await files_collection.find_one(query, sort=[("uploadDate", -1)])
    if not file_doc:
        return None

    file_id = file_doc.get("_id")
    return str(file_id) if isinstance(file_id, ObjectId) else None


def _parse_data_url(data_url: str) -> Dict[str, Any]:
    raw_value = _clean(data_url)
    if not raw_value:
        raise HTTPException(status_code=400, detail="Document data is required")

    content_type = None
    encoded_payload = raw_value
    if raw_value.startswith("data:"):
        header, separator, payload = raw_value.partition(",")
        if not separator:
            raise HTTPException(status_code=400, detail="Invalid document dataUrl format")

        header_value = header[5:]
        metadata_parts = [part.strip() for part in header_value.split(";") if part.strip()]
        if metadata_parts:
            content_type = _normalize_content_type(metadata_parts[0])
        if "base64" not in {part.lower() for part in metadata_parts[1:]}:
            raise HTTPException(status_code=400, detail="Only base64 document data is supported")
        encoded_payload = payload

    try:
        binary_data = base64.b64decode(encoded_payload, validate=True)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid base64 document content") from exc

    if not binary_data:
        raise HTTPException(status_code=400, detail="Document payload is empty")

    return {"bytes": binary_data, "contentType": content_type}


def _build_inline_image_preview_payload(
    document_key: str,
    document: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    if document_key not in IMAGE_ONLY_PROFILE_DOCUMENT_KEYS:
        return None

    raw_data_url = _clean(document.get("dataUrl"))
    if not raw_data_url or not raw_data_url.startswith("data:"):
        return None

    try:
        parsed_payload = _parse_data_url(raw_data_url)
    except HTTPException:
        return None

    content_type = _normalize_content_type(
        document.get("contentType") or parsed_payload.get("contentType")
    )
    if content_type not in PROFILE_IMAGE_CONTENT_TYPES:
        return None

    byte_length = len(parsed_payload["bytes"])
    if byte_length <= 0 or byte_length > INLINE_PROFILE_IMAGE_PREVIEW_MAX_BYTES:
        return None

    return {
        "dataUrl": raw_data_url,
        "contentType": content_type,
        "size": byte_length,
    }


def _validate_document_content_type(document_key: str, content_type: Optional[str]) -> str:
    normalized_type = _normalize_content_type(content_type)
    if not normalized_type:
        raise HTTPException(status_code=400, detail=f"{document_key} content type is required")

    allowed_types = (
        PROFILE_IMAGE_CONTENT_TYPES
        if document_key in IMAGE_ONLY_PROFILE_DOCUMENT_KEYS
        else PROFILE_DOCUMENT_CONTENT_TYPES
    )
    if normalized_type not in allowed_types:
        if document_key in IMAGE_ONLY_PROFILE_DOCUMENT_KEYS:
            raise HTTPException(
                status_code=400,
                detail=f"{document_key} supports only PNG, JPG/JPEG or SVG images",
            )
        raise HTTPException(
            status_code=400,
            detail=f"{document_key} supports only PNG, JPG/JPEG, SVG or PDF files",
        )

    return normalized_type


def _max_size_for_document(document_key: str) -> int:
    return 10 * 1024 * 1024 if document_key == "businessDocument" else 5 * 1024 * 1024


def _build_customer_profile_photo_access_url(
    request: Request,
    customer_user_id: str,
    customer_email: Optional[str],
) -> str:
    token = _create_expiring_token(
        {
            "sub": customer_user_id,
            "email": customer_email,
            "scope": CUSTOMER_PROFILE_PHOTO_TOKEN_SCOPE,
        },
        CUSTOMER_PROFILE_PHOTO_TOKEN_EXPIRES_MINUTES,
    )
    return f"{str(request.base_url).rstrip('/')}/api/customer/profile-photo?token={token}"


async def _store_document_in_gridfs(
    document_key: str,
    document: Dict[str, Any],
    profile_kind: str,
    user_id: str,
    user_email: Optional[str],
) -> Dict[str, Any]:
    payload = _sanitize_document_input(document)
    raw_data_url = payload.get("dataUrl")
    if not raw_data_url:
        raise HTTPException(status_code=400, detail=f"{document_key} content is required")

    parsed_payload = _parse_data_url(raw_data_url)
    parsed_content_type = parsed_payload.get("contentType")
    content_type = _validate_document_content_type(
        document_key,
        payload.get("contentType") or parsed_content_type,
    )

    binary_data = parsed_payload["bytes"]
    byte_length = len(binary_data)
    size = byte_length

    max_size = _max_size_for_document(document_key)
    if size > max_size:
        raise HTTPException(status_code=400, detail=f"{document_key} file is too large")

    filename = payload.get("name") or f"{document_key}.file"
    uploaded_at = datetime.utcnow()
    gridfs_file_id = await profile_documents_bucket.upload_from_stream(
        filename,
        BytesIO(binary_data),
        metadata={
            "profileKind": profile_kind,
            "documentKey": document_key,
            "userId": user_id,
            "userEmail": user_email,
            "contentType": content_type,
            "size": size,
            "uploadedAt": uploaded_at,
        },
    )

    return {
        "name": filename,
        "contentType": content_type,
        "size": size,
        "fileId": str(gridfs_file_id),
        "storage": "gridfs",
        "uploadedAt": uploaded_at,
    }


async def _delete_gridfs_file(file_id: Optional[str]) -> None:
    if not file_id:
        return
    object_id = _safe_object_id(file_id)
    if object_id is None:
        return
    try:
        await profile_documents_bucket.delete(object_id)
    except Exception:
        # Keep profile updates resilient even if the orphan cleanup fails.
        return


async def _gridfs_stream_reader(grid_out: Any):
    while True:
        chunk = await grid_out.readchunk()
        if not chunk:
            break
        yield chunk


async def _read_gridfs_file_payload(file_id: Optional[str]) -> Optional[Dict[str, Any]]:
    if not file_id or profile_documents_bucket is None:
        return None

    object_id = _safe_object_id(file_id)
    if object_id is None:
        return None

    try:
        grid_out = await profile_documents_bucket.open_download_stream(object_id)
    except Exception as exc:
        logger.debug("Unable to open GridFS file %s: %s", file_id, exc)
        return None

    try:
        return {
            "bytes": await grid_out.read(),
            "filename": _clean_optional_text(getattr(grid_out, "filename", None)),
            "metadata": grid_out.metadata if isinstance(grid_out.metadata, dict) else {},
            "uploadDate": getattr(grid_out, "upload_date", None),
        }
    except Exception as exc:
        logger.debug("Unable to read GridFS file %s: %s", file_id, exc)
        return None
    finally:
        close_result = None
        try:
            close_method = getattr(grid_out, "close", None)
            if callable(close_method):
                close_result = close_method()
            if close_result is not None and asyncio.iscoroutine(close_result):
                await close_result
        except Exception:
            pass


def _sanitize_document_input(document: Any) -> Dict[str, Any]:
    if not isinstance(document, dict):
        return {
            "name": None,
            "contentType": None,
            "size": 0,
            "dataUrl": None,
            "fileId": None,
        }

    try:
        size = int(document.get("size") or 0)
    except (TypeError, ValueError):
        size = 0

    return {
        "name": _clean(document.get("name")),
        "contentType": _normalize_content_type(document.get("contentType")),
        "size": max(size, 0),
        "dataUrl": _clean(document.get("dataUrl")),
        "fileId": _extract_document_file_id(document),
    }


def _profile_has_submission_content(profile: Optional[Dict[str, Any]]) -> bool:
    if not profile:
        return False

    form_data = profile.get("formData")
    if isinstance(form_data, dict):
        for value in form_data.values():
            if isinstance(value, str) and _clean(value):
                return True
            if value not in (None, "", [], {}):
                return True

    documents = profile.get("documents")
    if isinstance(documents, dict):
        for document in documents.values():
            if isinstance(document, dict):
                if _extract_document_file_id(document):
                    return True
                if _clean(document.get("dataUrl")):
                    return True
                if _clean(document.get("name")):
                    return True
                try:
                    if int(document.get("size") or 0) > 0:
                        return True
                except (TypeError, ValueError):
                    pass

    if isinstance(profile.get("submittedAt"), datetime):
        return True

    return False


def _profile_matches_driver_user_id(profile: Optional[Dict[str, Any]], driver_user_id: str) -> bool:
    if not profile:
        return False
    value = profile.get("driverUserId")
    return value is not None and str(value) == str(driver_user_id)


def _profile_matches_driver_email(profile: Optional[Dict[str, Any]], driver_email: Optional[str]) -> bool:
    if not profile or not driver_email:
        return False
    profile_email = _clean(str(profile.get("driverEmail") or "").lower())
    normalized_email = _clean(driver_email.lower())
    return bool(profile_email and normalized_email and profile_email == normalized_email)


def _profile_matches_customer_user_id(profile: Optional[Dict[str, Any]], customer_user_id: str) -> bool:
    if not profile:
        return False
    value = profile.get("customerUserId")
    return value is not None and str(value) == str(customer_user_id)


def _profile_matches_customer_email(profile: Optional[Dict[str, Any]], customer_email: Optional[str]) -> bool:
    if not profile or not customer_email:
        return False
    profile_email = _clean(str(profile.get("customerEmail") or "").lower())
    normalized_email = _clean(customer_email.lower())
    return bool(profile_email and normalized_email and profile_email == normalized_email)


def _profile_sort_timestamp(profile: Dict[str, Any]) -> datetime:
    for key in ("updatedAt", "reviewedAt", "submittedAt", "createdAt"):
        value = profile.get(key)
        if isinstance(value, datetime):
            return value
    return datetime.min


def _agency_profile_projection(
    include_documents: bool = True,
    include_document_data: bool = True,
) -> Optional[Dict[str, int]]:
    projection: Dict[str, int] = {}
    if not include_documents:
        projection["documents"] = 0
        return projection

    for key in AGENCY_PROFILE_DOCUMENT_KEYS:
        projection[f"documents.{key}.dataUrl"] = 0
        if not include_document_data:
            projection[f"documents.{key}.previewDataUrl"] = 0
    return projection


def _customer_profile_projection(
    include_documents: bool = True,
    include_document_data: bool = True,
) -> Optional[Dict[str, int]]:
    projection: Dict[str, int] = {}
    if not include_documents:
        projection["documents"] = 0
        return projection

    for key in CUSTOMER_PROFILE_DOCUMENT_KEYS:
        projection[f"documents.{key}.dataUrl"] = 0
        if not include_document_data:
            projection[f"documents.{key}.previewDataUrl"] = 0
    return projection


async def _find_best_agency_profile(
    driver_user_id: str,
    driver_email: Optional[str] = None,
    include_documents: bool = False,
    include_document_data: bool = False,
) -> Optional[Dict[str, Any]]:
    normalized_email = _clean(driver_email.lower() if driver_email else None)

    query_or: List[Dict[str, Any]] = []
    if driver_user_id:
        query_or.append({"driverUserId": driver_user_id})
        user_object_id = _safe_object_id(driver_user_id)
        if user_object_id is not None:
            query_or.append({"driverUserId": user_object_id})
    if normalized_email:
        query_or.append({"driverEmail": normalized_email})
    if not query_or:
        return None

    projection = _agency_profile_projection(
        include_documents=include_documents,
        include_document_data=include_document_data,
    )
    profiles = await agency_profiles_collection.find({"$or": query_or}, projection).to_list(length=20)
    if not profiles:
        return None

    status_rank = {"approved": 3, "pending": 2, "rejected": 1, None: 0}

    def _sort_key(profile: Dict[str, Any]) -> Any:
        normalized_status = _normalize_verification_status(profile.get("verificationStatus"))
        return (
            1 if _profile_matches_driver_user_id(profile, driver_user_id) else 0,
            1 if _profile_matches_driver_email(profile, normalized_email) else 0,
            status_rank.get(normalized_status, 0),
            1 if _profile_has_submission_content(profile) else 0,
            _profile_sort_timestamp(profile),
            str(profile.get("_id", "")),
        )

    return max(profiles, key=_sort_key)


async def _resolve_agency_profile_context(
    driver_user_id: str,
    driver_email: Optional[str] = None,
    include_profile: bool = True,
    include_documents: bool = False,
    include_document_data: bool = False,
) -> Dict[str, Any]:
    driver_user = await _get_user_by_id(driver_user_id)
    normalized_email = _clean(driver_email.lower() if driver_email else None)
    if not normalized_email and driver_user:
        normalized_email = _clean(str(driver_user.get("email") or "").lower())

    profile_stub = await _find_best_agency_profile(
        driver_user_id,
        normalized_email,
        include_documents=False,
        include_document_data=False,
    )
    profile_status = (
        _normalize_verification_status(profile_stub.get("verificationStatus"))
        if profile_stub
        else None
    )
    user_status = _normalize_verification_status(driver_user.get("driverProfileStatus")) if driver_user else None
    profile_matches_user = _profile_matches_driver_user_id(profile_stub, driver_user_id)
    has_submission = _profile_has_submission_content(profile_stub)

    if profile_matches_user and profile_status:
        resolved_status = profile_status
    elif user_status:
        resolved_status = user_status
    elif profile_status:
        resolved_status = profile_status
    elif has_submission:
        resolved_status = "pending"
    else:
        resolved_status = "not_submitted"

    if profile_stub:
        repair_fields: Dict[str, Any] = {}
        driver_user_id_in_profile = profile_stub.get("driverUserId")
        if driver_user_id_in_profile in (None, "") and driver_user_id:
            repair_fields["driverUserId"] = driver_user_id

        current_profile_email = _clean(str(profile_stub.get("driverEmail") or "").lower())
        if not current_profile_email and normalized_email:
            repair_fields["driverEmail"] = normalized_email

        if not profile_status and resolved_status in AGENCY_PROFILE_ALLOWED_STATUSES:
            repair_fields["verificationStatus"] = resolved_status

        if repair_fields:
            repair_fields["updatedAt"] = datetime.utcnow()
            try:
                await agency_profiles_collection.update_one(
                    {"_id": profile_stub["_id"]},
                    {"$set": repair_fields},
                )
                profile_stub.update(repair_fields)
            except DuplicateKeyError:
                # Ignore repair collisions on legacy duplicate records.
                pass

    if driver_user and resolved_status in AGENCY_PROFILE_ALLOWED_STATUSES and user_status != resolved_status:
        await _set_agency_profile_status(driver_user_id, resolved_status)

    profile: Optional[Dict[str, Any]] = None
    if include_profile and profile_stub:
        projection = _agency_profile_projection(
            include_documents=include_documents,
            include_document_data=include_document_data,
        )
        profile = await agency_profiles_collection.find_one(
            {"_id": profile_stub["_id"]},
            projection,
        )
        if not profile:
            profile = profile_stub

    return {
        "profile": profile,
        "status": resolved_status,
        "driverUser": driver_user,
        "email": normalized_email,
    }


async def _find_best_customer_profile(
    customer_user_id: str,
    customer_email: Optional[str] = None,
    include_documents: bool = True,
    include_document_data: bool = False,
) -> Optional[Dict[str, Any]]:
    normalized_email = _clean(customer_email.lower() if customer_email else None)

    query_or: List[Dict[str, Any]] = []
    if customer_user_id:
        query_or.append({"customerUserId": customer_user_id})
        user_object_id = _safe_object_id(customer_user_id)
        if user_object_id is not None:
            query_or.append({"customerUserId": user_object_id})
    if normalized_email:
        query_or.append({"customerEmail": normalized_email})
    if not query_or:
        return None

    projection = _customer_profile_projection(
        include_documents=include_documents,
        include_document_data=include_document_data,
    )
    profiles = await customer_profiles_collection.find({"$or": query_or}, projection).to_list(length=20)
    if not profiles:
        return None

    status_rank = {"approved": 3, "pending": 2, "rejected": 1, None: 0}

    def _sort_key(profile: Dict[str, Any]) -> Any:
        normalized_status = _normalize_customer_verification_status(profile.get("verificationStatus"))
        return (
            1 if _profile_matches_customer_user_id(profile, customer_user_id) else 0,
            1 if _profile_matches_customer_email(profile, normalized_email) else 0,
            status_rank.get(normalized_status, 0),
            1 if _profile_has_submission_content(profile) else 0,
            _profile_sort_timestamp(profile),
            str(profile.get("_id", "")),
        )

    return max(profiles, key=_sort_key)


async def _resolve_customer_profile_context(
    customer_user_id: str,
    customer_email: Optional[str],
    include_profile: bool = True,
    include_documents: bool = True,
    include_document_data: bool = False,
) -> Dict[str, Any]:
    customer_user = await _get_user_by_id(customer_user_id)
    normalized_email = _clean(customer_email.lower() if customer_email else None)
    if not normalized_email and customer_user:
        normalized_email = _clean(str(customer_user.get("email") or "").lower())

    profile_stub = await _find_best_customer_profile(
        customer_user_id,
        normalized_email,
        include_documents=False,
        include_document_data=False,
    )

    profile_status = (
        _normalize_customer_verification_status(profile_stub.get("verificationStatus"))
        if profile_stub
        else None
    )
    user_status = _normalize_customer_verification_status(customer_user.get("customerProfileStatus")) if customer_user else None
    profile_matches_user = _profile_matches_customer_user_id(profile_stub, customer_user_id)
    has_submission = _profile_has_submission_content(profile_stub)

    if profile_matches_user and profile_status:
        resolved_status = profile_status
    elif user_status:
        resolved_status = user_status
    elif profile_status:
        resolved_status = profile_status
    elif has_submission:
        resolved_status = "pending"
    else:
        resolved_status = "not_submitted"

    if profile_stub:
        repair_fields: Dict[str, Any] = {}
        customer_user_id_in_profile = profile_stub.get("customerUserId")
        if customer_user_id_in_profile in (None, "") and customer_user_id:
            repair_fields["customerUserId"] = customer_user_id

        current_profile_email = _clean(str(profile_stub.get("customerEmail") or "").lower())
        if not current_profile_email and normalized_email:
            repair_fields["customerEmail"] = normalized_email

        if not profile_status and resolved_status in CUSTOMER_PROFILE_ALLOWED_STATUSES:
            repair_fields["verificationStatus"] = resolved_status

        if repair_fields:
            repair_fields["updatedAt"] = datetime.utcnow()
            try:
                await customer_profiles_collection.update_one(
                    {"_id": profile_stub["_id"]},
                    {"$set": repair_fields},
                )
                profile_stub.update(repair_fields)
            except DuplicateKeyError:
                # Ignore repair collisions on legacy duplicate records.
                pass

    if customer_user and resolved_status in CUSTOMER_PROFILE_ALLOWED_STATUSES and user_status != resolved_status:
        await _set_customer_profile_status(customer_user_id, resolved_status)

    profile: Optional[Dict[str, Any]] = None
    if include_profile and profile_stub:
        projection = _customer_profile_projection(
            include_documents=include_documents,
            include_document_data=include_document_data,
        )
        profile = await customer_profiles_collection.find_one(
            {"_id": profile_stub["_id"]},
            projection,
        )
        if not profile:
            profile = profile_stub

    return {
        "profile": profile,
        "status": resolved_status,
        "customerUser": customer_user,
        "email": normalized_email,
    }


async def _hydrate_customer_profile_photo_for_response(
    profile: Optional[Dict[str, Any]],
    customer_user_id: str,
    customer_email: Optional[str],
    request: Request,
) -> None:
    if not isinstance(profile, dict):
        return

    documents = profile.get("documents")
    if not isinstance(documents, dict):
        documents = {}
        profile["documents"] = documents

    profile_photo = documents.get("profilePhoto")
    if not isinstance(profile_photo, dict):
        profile_photo = {}
        documents["profilePhoto"] = profile_photo

    if _clean_optional_text(profile_photo.get("previewDataUrl")):
        return

    if _clean_optional_text(profile_photo.get("dataUrl")) and not _extract_document_file_id(profile_photo):
        profile_photo["previewDataUrl"] = profile_photo.get("dataUrl")
        return

    latest_file_id = await _find_latest_customer_document_file_id(
        "profilePhoto",
        customer_user_id,
        customer_email,
    )
    resolved_file_id = _extract_document_file_id(profile_photo) or latest_file_id
    if not resolved_file_id:
        return

    profile_photo["fileId"] = resolved_file_id
    profile_photo["previewDataUrl"] = _build_customer_profile_photo_access_url(
        request,
        customer_user_id,
        customer_email,
    )


def _serialize_document(
    document: Dict[str, Any],
    include_data_url: bool = True,
) -> Dict[str, Any]:
    file_id = _extract_document_file_id(document)
    preview_data_url = _clean(document.get("previewDataUrl"))
    data_url = _clean(document.get("dataUrl"))
    serialized = {
        "name": document.get("name"),
        "contentType": _normalize_content_type(document.get("contentType")),
        "size": document.get("size"),
        "fileId": file_id,
        "storage": document.get("storage") or ("gridfs" if file_id else None),
        "uploadedAt": _to_iso(document.get("uploadedAt")),
    }
    if include_data_url:
        if preview_data_url:
            serialized["dataUrl"] = document.get("previewDataUrl")
        elif data_url and not file_id:
            serialized["dataUrl"] = document.get("dataUrl")
    return serialized


def _serialize_agency_profile(
    profile: Dict[str, Any],
    include_documents: bool = True,
    include_document_data: bool = True,
) -> Dict[str, Any]:
    documents: Dict[str, Any] = profile.get("documents", {}) or {}
    document_count = 0
    serialized_documents: Dict[str, Any] = {}
    uploaded_document_keys: List[str] = []

    for key, value in documents.items():
        if not value:
            continue
        if isinstance(value, dict):
            file_id = _extract_document_file_id(value)
            try:
                document_size = int(value.get("size") or 0)
            except (TypeError, ValueError):
                document_size = 0
            has_document_data = bool(
                file_id
                or value.get("dataUrl")
                or value.get("name")
                or document_size
            )
            if not has_document_data:
                continue

            document_count += 1
            uploaded_document_keys.append(key)
            if include_documents:
                serialized_documents[key] = _serialize_document(
                    value,
                    include_data_url=include_document_data,
                )

    normalized_status = _normalize_verification_status(profile.get("verificationStatus"))
    if not normalized_status:
        normalized_status = "pending" if _profile_has_submission_content(profile) else "not_submitted"

    return {
        "id": str(profile.get("_id")),
        "driverUserId": profile.get("driverUserId"),
        "driverName": profile.get("driverName"),
        "driverEmail": profile.get("driverEmail"),
        "formData": profile.get("formData", {}),
        "documents": serialized_documents if include_documents else {},
        "uploadedDocumentKeys": uploaded_document_keys,
        "documentCount": document_count,
        "verificationStatus": normalized_status,
        "reviewNote": profile.get("reviewNote"),
        "reviewedBy": profile.get("reviewedBy"),
        "submittedAt": _to_iso(profile.get("submittedAt")),
        "reviewedAt": _to_iso(profile.get("reviewedAt")),
        "updatedAt": _to_iso(profile.get("updatedAt")),
        "createdAt": _to_iso(profile.get("createdAt")),
    }


def _serialize_customer_profile(
    profile: Dict[str, Any],
    include_documents: bool = True,
    include_document_data: bool = True,
) -> Dict[str, Any]:
    documents: Dict[str, Any] = profile.get("documents", {}) or {}
    document_count = 0
    serialized_documents: Dict[str, Any] = {}
    uploaded_document_keys: List[str] = []

    for key, value in documents.items():
        if not value:
            continue
        if isinstance(value, dict):
            file_id = _extract_document_file_id(value)
            try:
                document_size = int(value.get("size") or 0)
            except (TypeError, ValueError):
                document_size = 0
            has_document_data = bool(
                file_id
                or value.get("dataUrl")
                or value.get("name")
                or document_size
            )
            if not has_document_data:
                continue

            document_count += 1
            uploaded_document_keys.append(key)
            if include_documents:
                serialized_documents[key] = _serialize_document(
                    value,
                    include_data_url=include_document_data,
                )

    normalized_status = _normalize_customer_verification_status(profile.get("verificationStatus"))
    if not normalized_status:
        normalized_status = "pending" if _profile_has_submission_content(profile) else "not_submitted"

    return {
        "id": str(profile.get("_id")),
        "customerUserId": profile.get("customerUserId"),
        "customerName": profile.get("customerName"),
        "customerEmail": profile.get("customerEmail"),
        "formData": profile.get("formData", {}),
        "documents": serialized_documents if include_documents else {},
        "uploadedDocumentKeys": uploaded_document_keys,
        "documentCount": document_count,
        "verificationStatus": normalized_status,
        "reviewNote": profile.get("reviewNote"),
        "reviewedBy": profile.get("reviewedBy"),
        "submittedAt": _to_iso(profile.get("submittedAt")),
        "reviewedAt": _to_iso(profile.get("reviewedAt")),
        "updatedAt": _to_iso(profile.get("updatedAt")),
        "createdAt": _to_iso(profile.get("createdAt")),
    }


def _serialize_vehicle(vehicle: Dict[str, Any]) -> Dict[str, Any]:
    load_capacity = _to_int(vehicle.get("loadCapacity"), 0)
    available_space = _to_int(vehicle.get("availableSpace"), 0)
    price = _to_int(vehicle.get("price"), 0)
    operating_cities = _parse_operating_cities(
        vehicle.get("operatingCities") or vehicle.get("operating_cities")
    )
    operating_states = _parse_operating_states(
        vehicle.get("operatingStates") or vehicle.get("operating_states")
    )
    last_known_lat = _parse_coordinate(
        vehicle.get("lastKnownLat")
        if vehicle.get("lastKnownLat") is not None
        else vehicle.get("last_known_lat")
    )
    last_known_lng = _parse_coordinate(
        vehicle.get("lastKnownLng")
        if vehicle.get("lastKnownLng") is not None
        else vehicle.get("last_known_lng")
    )
    has_last_known_coords = (
        last_known_lat is not None
        and last_known_lng is not None
        and -90.0 <= last_known_lat <= 90.0
        and -180.0 <= last_known_lng <= 180.0
    )
    truck_type_raw = _clean(str(vehicle.get("truckType") or vehicle.get("vehicleType") or "").lower())
    truck_type = TRUCK_TYPE_ALIASES.get(truck_type_raw or "", truck_type_raw or vehicle.get("vehicleType"))

    return {
        "id": str(vehicle.get("_id")),
        "driverUserId": vehicle.get("driverUserId"),
        "driverEmail": vehicle.get("driverEmail"),
        "vehicleNumber": vehicle.get("vehicleNumber"),
        "vehicleType": truck_type,
        "truckType": truck_type,
        "operatingCities": operating_cities,
        "operating_cities": operating_cities,
        "operatingStates": operating_states,
        "operating_states": operating_states,
        "availableFromDate": vehicle.get("availableFromDate") or vehicle.get("available_from_date") or vehicle.get("date"),
        "availableUntilDate": vehicle.get("availableUntilDate") or vehicle.get("available_until_date"),
        "available_from_date": vehicle.get("availableFromDate") or vehicle.get("available_from_date") or vehicle.get("date"),
        "available_until_date": vehicle.get("availableUntilDate") or vehicle.get("available_until_date"),
        "loadCapacity": load_capacity,
        "source": vehicle.get("source"),
        "destination": vehicle.get("destination"),
        "date": vehicle.get("date"),
        "time": vehicle.get("time"),
        "price": price,
        "availableSpace": available_space,
        "driverName": vehicle.get("driverName"),
        "driverNumber": vehicle.get("driverNumber"),
        "driverLicenseNumber": vehicle.get("driverLicenseNumber"),
        "lastKnownLat": round(last_known_lat, 7) if has_last_known_coords else None,
        "lastKnownLng": round(last_known_lng, 7) if has_last_known_coords else None,
        "last_known_lat": round(last_known_lat, 7) if has_last_known_coords else None,
        "last_known_lng": round(last_known_lng, 7) if has_last_known_coords else None,
        "status": vehicle.get("status", "unavailable" if available_space <= 0 else "active"),
        "createdAt": _to_iso(vehicle.get("createdAt")),
        "updatedAt": _to_iso(vehicle.get("updatedAt")),
    }


def _vehicle_feature_tags(vehicle_type: Optional[str]) -> List[str]:
    normalized = _clean(vehicle_type.lower() if vehicle_type else None) or ""
    features = ["GPS Tracking", "Insurance Covered"]
    if "refrigerated" in normalized or "reefer" in normalized:
        features.append("Temperature Control")
    if "container" in normalized:
        features.append("Sealed Container")
    if "trailer" in normalized:
        features.append("Heavy Load Specialist")
    if "mini" in normalized or "tempo" in normalized:
        features.append("Express Delivery")
    return features


def _estimate_driver_rating(experience_years: Optional[int]) -> float:
    if experience_years is None:
        return 4.6
    try:
        years = max(int(experience_years), 0)
    except (TypeError, ValueError):
        years = 0
    rating = 4.3 + min(years, 20) * 0.03
    return round(min(rating, 5.0), 1)


def _serialize_transport_for_customer(
    vehicle: Dict[str, Any],
    driver_experience: Optional[int] = None,
    pickup_match: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    price_per_kg = _to_int(vehicle.get("price"), 0)
    load_capacity = _to_int(vehicle.get("loadCapacity"), 0)
    available_capacity = _to_int(vehicle.get("availableSpace"), 0)
    vehicle_type_raw = _clean(str(vehicle.get("truckType") or vehicle.get("vehicleType") or "").lower())
    vehicle_type = TRUCK_TYPE_ALIASES.get(vehicle_type_raw or "", vehicle_type_raw or vehicle.get("vehicleType"))
    operating_cities = _parse_operating_cities(
        vehicle.get("operatingCities") or vehicle.get("operating_cities")
    )
    operating_states = _parse_operating_states(
        vehicle.get("operatingStates") or vehicle.get("operating_states")
    )
    pickup_match_type = _clean(str((pickup_match or {}).get("matchType") or "").upper()) or None
    pickup_match_distance = _parse_coordinate((pickup_match or {}).get("distanceKm"))
    if pickup_match_distance is not None:
        pickup_match_distance = round(pickup_match_distance, 2)
    experience_years = 0
    if driver_experience is not None:
        try:
            experience_years = int(driver_experience)
        except (TypeError, ValueError):
            experience_years = 0

    legacy_from_city = vehicle.get("source")
    legacy_to_city = vehicle.get("destination")
    available_from_date = (
        vehicle.get("availableFromDate")
        or vehicle.get("available_from_date")
        or vehicle.get("date")
    )
    available_until_date = vehicle.get("availableUntilDate") or vehicle.get("available_until_date")

    return {
        "id": str(vehicle.get("_id")),
        "vehicleNumber": vehicle.get("vehicleNumber"),
        "type": vehicle_type,
        "truckType": vehicle_type,
        "operatingCities": operating_cities,
        "operating_cities": operating_cities,
        "operatingStates": operating_states,
        "operating_states": operating_states,
        "availableFromDate": available_from_date,
        "availableUntilDate": available_until_date,
        "available_from_date": available_from_date,
        "available_until_date": available_until_date,
        "capacity": load_capacity,
        "availableCapacity": available_capacity,
        "fromCity": legacy_from_city or (operating_cities[0] if operating_cities else None),
        "toCity": legacy_to_city or (operating_cities[-1] if operating_cities else None),
        "departureDate": vehicle.get("date") or available_from_date,
        "pricePerKg": price_per_kg,
        "driverName": vehicle.get("driverName"),
        "driverRating": _estimate_driver_rating(experience_years),
        "driverExperience": f"{experience_years} years" if experience_years else "New",
        "driverPhone": vehicle.get("driverNumber"),
        "features": _vehicle_feature_tags(vehicle_type),
        "status": vehicle.get("status", "unavailable" if available_capacity <= 0 else "active"),
        "isLegacyRouteBased": not bool(operating_cities),
        "pickupMatchType": pickup_match_type,
        "pickupMatchDistanceKm": pickup_match_distance,
    }


def _booking_status_message(booking: Dict[str, Any]) -> Optional[str]:
    status = _clean(str(booking.get("status") or "").lower())
    if status == "in-transit":
        status = "in_transit"
    if status == "pending":
        return "Waiting for agency acceptance."
    if status in {"assigned", "confirmed", "accepted"}:
        accepted_by = (
            booking.get("acceptedByName")
            or booking.get("driverCompanyName")
            or booking.get("driverName")
        )
        if accepted_by:
            return f"Your request has been accepted by {accepted_by}."
        return "Your request has been accepted by the agency."
    if status == "driver_en_route":
        return "Driver is on the way to pickup location."
    if status == "pickup_near":
        return "Driver is near pickup location."
    if status == "pickup_arrived":
        return "Driver has arrived at pickup location."
    if status == "pickup_started":
        return "Pickup has started."
    if status == "in_transit":
        return "Shipment is in transit."
    if status == "delivered":
        return "Shipment delivered successfully."
    if status == "completed":
        return "Shipment completed."
    return None


def _is_booking_completed(booking: Dict[str, Any]) -> bool:
    status = _clean(str(booking.get("status") or "").lower()) or ""
    if status in {"completed", "delivered"}:
        return True
    tracking_obj = booking.get("tracking") if isinstance(booking.get("tracking"), dict) else {}
    stage = _clean(str(tracking_obj.get("stage") or ""))
    return stage == TRACKING_STAGE_COMPLETED


def _serialize_support_booking_summary(booking: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(booking.get("_id")),
        "status": booking.get("status"),
        "route": booking.get("route"),
        "fromCity": booking.get("fromCity"),
        "toCity": booking.get("toCity"),
        "travelDate": booking.get("travelDate") or booking.get("pickup_date"),
        "bookingDate": booking.get("bookingDate"),
        "vehicleNumber": booking.get("vehicleNumber"),
        "cargoType": booking.get("cargoType"),
        "cargoWeight": booking.get("cargoWeight"),
        "totalAmount": booking.get("totalAmount"),
    }


async def _build_support_party_summary(booking: Dict[str, Any], party_role: str) -> Dict[str, Any]:
    normalized_role = "agency" if party_role == "agency" else "customer"
    if normalized_role == "customer":
        customer_user_id = _clean(str(booking.get("customerUserId") or ""))
        customer_user = await _get_user_by_id(customer_user_id) if customer_user_id else None
        customer_email = _clean(
            str(
                booking.get("customerEmail")
                or (customer_user.get("email") if customer_user else "")
                or ""
            ).lower()
        )
        customer_profile = None
        if customer_user_id or customer_email:
            customer_profile = await _find_best_customer_profile(
                customer_user_id or "",
                customer_email,
                include_documents=False,
                include_document_data=False,
            )
        customer_form = customer_profile.get("formData", {}) if isinstance(customer_profile, dict) else {}
        business_name = _clean(customer_form.get("businessName"))
        full_name = _clean(customer_form.get("fullName"))
        return {
            "role": "customer",
            "userId": customer_user_id or None,
            "name": full_name or _clean(booking.get("customerName")) or _clean(customer_user.get("name") if customer_user else None) or "Customer",
            "companyName": business_name,
            "contactName": full_name or _clean(booking.get("customerName")) or _clean(customer_user.get("name") if customer_user else None),
            "email": customer_email,
            "mobile": _clean(customer_form.get("mobile")) or _clean(booking.get("customerMobile")) or _clean(customer_user.get("mobile") if customer_user else None),
        }

    agency_user_id = _clean(str(booking.get("driverUserId") or ""))
    agency_user = await _get_user_by_id(agency_user_id) if agency_user_id else None
    agency_email = _clean(
        str(
            booking.get("driverEmail")
            or (agency_user.get("email") if agency_user else "")
            or ""
        ).lower()
    )
    agency_profile = None
    if agency_user_id or agency_email:
        agency_profile = await _find_best_agency_profile(
            agency_user_id or "",
            agency_email,
            include_documents=False,
            include_document_data=False,
        )
    agency_form = agency_profile.get("formData", {}) if isinstance(agency_profile, dict) else {}
    company_name = _clean(agency_form.get("companyName")) or _clean(booking.get("driverCompanyName"))
    contact_name = _clean(agency_form.get("fullName")) or _clean(booking.get("driverName")) or _clean(agency_user.get("name") if agency_user else None)
    return {
        "role": "agency",
        "userId": agency_user_id or None,
        "name": company_name or contact_name or "Agency",
        "companyName": company_name,
        "contactName": contact_name,
        "email": agency_email,
        "mobile": _clean(agency_form.get("companyMobile")) or _clean(agency_form.get("mobile")) or _clean(agency_user.get("mobile") if agency_user else None),
    }


async def _build_booking_support_context(booking: Dict[str, Any], viewer_role: str) -> Dict[str, Any]:
    customer_party = await _build_support_party_summary(booking, "customer")
    agency_party = await _build_support_party_summary(booking, "agency")
    viewer = customer_party if viewer_role == "customer" else agency_party
    opposite_party = agency_party if viewer_role == "customer" else customer_party
    return {
        "booking": _serialize_support_booking_summary(booking),
        "submittedBy": viewer,
        "oppositeParty": opposite_party,
    }


async def _get_completed_booking_for_support(
    booking_id: str,
    viewer_role: str,
    viewer_user_id: str,
) -> Dict[str, Any]:
    booking_object_id = _parse_object_id(booking_id, "booking_id")
    booking = await bookings_collection.find_one({"_id": booking_object_id})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    ownership_key = "customerUserId" if viewer_role == "customer" else "driverUserId"
    if str(booking.get(ownership_key) or "") != viewer_user_id:
        raise HTTPException(status_code=403, detail="You are not authorized for this booking")
    if not _is_booking_completed(booking):
        raise HTTPException(status_code=409, detail="Help & support is available after trip completion only")
    return booking


def _serialize_complaint(complaint: Dict[str, Any]) -> Dict[str, Any]:
    booking = complaint.get("booking") if isinstance(complaint.get("booking"), dict) else {}
    submitted_by = complaint.get("submittedBy") if isinstance(complaint.get("submittedBy"), dict) else {}
    opposite_party = complaint.get("oppositeParty") if isinstance(complaint.get("oppositeParty"), dict) else {}
    resolved_by = complaint.get("resolvedBy") if isinstance(complaint.get("resolvedBy"), dict) else {}
    return {
        "id": str(complaint.get("_id")),
        "type": complaint.get("type") or "booking_support",
        "status": complaint.get("status") or "open",
        "message": complaint.get("message"),
        "booking": {
            "id": booking.get("id") or complaint.get("bookingId"),
            "status": booking.get("status") or complaint.get("bookingStatus"),
            "route": booking.get("route"),
            "fromCity": booking.get("fromCity"),
            "toCity": booking.get("toCity"),
            "travelDate": booking.get("travelDate"),
            "bookingDate": booking.get("bookingDate"),
            "vehicleNumber": booking.get("vehicleNumber"),
            "cargoType": booking.get("cargoType"),
            "cargoWeight": booking.get("cargoWeight"),
            "totalAmount": booking.get("totalAmount"),
        },
        "submittedBy": {
            "role": submitted_by.get("role"),
            "userId": submitted_by.get("userId"),
            "name": submitted_by.get("name"),
            "companyName": submitted_by.get("companyName"),
            "contactName": submitted_by.get("contactName"),
            "email": submitted_by.get("email"),
            "mobile": submitted_by.get("mobile"),
        },
        "oppositeParty": {
            "role": opposite_party.get("role"),
            "userId": opposite_party.get("userId"),
            "name": opposite_party.get("name"),
            "companyName": opposite_party.get("companyName"),
            "contactName": opposite_party.get("contactName"),
            "email": opposite_party.get("email"),
            "mobile": opposite_party.get("mobile"),
        },
        "createdAt": _to_iso_string(complaint.get("createdAt")),
        "updatedAt": _to_iso_string(complaint.get("updatedAt")),
        "resolvedAt": _to_iso_string(complaint.get("resolvedAt")),
        "resolvedBy": {
            "role": resolved_by.get("role"),
            "name": resolved_by.get("name"),
            "email": resolved_by.get("email"),
        },
    }


def _serialize_booking_for_customer(booking: Dict[str, Any]) -> Dict[str, Any]:
    tracking_obj = booking.get("tracking") if isinstance(booking.get("tracking"), dict) else {}
    tracking_snapshot = _build_tracking_snapshot(booking)
    return {
        "id": str(booking.get("_id")),
        "vehicleId": booking.get("vehicleId"),
        "vehicleNumber": booking.get("vehicleNumber"),
        "driverName": booking.get("driverName"),
        "driverCompanyName": booking.get("driverCompanyName"),
        "route": booking.get("route"),
        "fromCity": booking.get("fromCity"),
        "toCity": booking.get("toCity"),
        "pickup_full_address": booking.get("pickup_full_address"),
        "pickupFullAddress": booking.get("pickup_full_address"),
        "pickup_area": booking.get("pickup_area"),
        "pickupArea": booking.get("pickup_area"),
        "pickup_city": booking.get("pickup_city"),
        "pickupCity": booking.get("pickup_city"),
        "pickup_state": booking.get("pickup_state"),
        "pickupState": booking.get("pickup_state"),
        "pickup_pincode": booking.get("pickup_pincode"),
        "pickupPincode": booking.get("pickup_pincode"),
        "pickup_contact_name": booking.get("pickup_contact_name"),
        "pickupContactName": booking.get("pickup_contact_name"),
        "pickup_phone": booking.get("pickup_phone"),
        "pickupPhone": booking.get("pickup_phone"),
        "pickup_date": booking.get("pickup_date"),
        "pickupDate": booking.get("pickup_date"),
        "pickup_time_window_from": booking.get("pickup_time_window_from"),
        "pickupTimeWindowFrom": booking.get("pickup_time_window_from"),
        "pickup_time_window_to": booking.get("pickup_time_window_to"),
        "pickupTimeWindowTo": booking.get("pickup_time_window_to"),
        "drop_full_address": booking.get("drop_full_address"),
        "dropFullAddress": booking.get("drop_full_address"),
        "drop_area": booking.get("drop_area"),
        "dropArea": booking.get("drop_area"),
        "drop_city": booking.get("drop_city"),
        "dropCity": booking.get("drop_city"),
        "drop_state": booking.get("drop_state"),
        "dropState": booking.get("drop_state"),
        "drop_pincode": booking.get("drop_pincode"),
        "dropPincode": booking.get("drop_pincode"),
        "receiver_name": booking.get("receiver_name"),
        "receiverName": booking.get("receiver_name"),
        "receiver_phone": booking.get("receiver_phone"),
        "receiverPhone": booking.get("receiver_phone"),
        "cargoWeight": booking.get("cargoWeight"),
        "weight": booking.get("cargoWeight"),
        "cargoType": booking.get("cargoType"),
        "fragile": _to_bool(booking.get("fragile")),
        "helpers_required": _to_bool(booking.get("helpers_required")),
        "helpersRequired": _to_bool(booking.get("helpers_required")),
        "pricePerKg": booking.get("pricePerKg"),
        "totalAmount": booking.get("totalAmount"),
        "pickupMatchType": booking.get("pickupMatchType"),
        "pickupMatchDistanceKm": booking.get("pickupMatchDistanceKm"),
        "bookingDate": booking.get("bookingDate"),
        "travelDate": booking.get("travelDate"),
        "status": booking.get("status"),
        "paymentStatus": booking.get("paymentStatus"),
        "paymentMethod": booking.get("paymentMethod"),
        "acceptedByName": booking.get("acceptedByName"),
        "statusMessage": _booking_status_message(booking),
        "trackingStage": tracking_snapshot.get("stage"),
        "trackingStatus": tracking_snapshot.get("status"),
        "trackingOnline": tracking_snapshot.get("isOnline"),
        "trackingLastSeenAt": tracking_snapshot.get("lastSeenAt"),
        "pickupLocation": tracking_snapshot.get("pickup"),
        "dropLocation": tracking_snapshot.get("drop"),
        "lastLocation": tracking_snapshot.get("lastLocation"),
        "trackingGoogleMapsUrl": tracking_snapshot.get("googleMapsUrl"),
        "trackingLink": tracking_obj.get("driverLink"),
        "createdAt": booking.get("createdAt"),
    }


def _serialize_booking_for_agency(booking: Dict[str, Any]) -> Dict[str, Any]:
    tracking_obj = booking.get("tracking") if isinstance(booking.get("tracking"), dict) else {}
    tracking_snapshot = _build_tracking_snapshot(booking)
    return {
        "id": str(booking.get("_id")),
        "vehicleId": booking.get("vehicleId"),
        "vehicleNumber": booking.get("vehicleNumber"),
        "fromCity": booking.get("fromCity"),
        "toCity": booking.get("toCity"),
        "pickup_full_address": booking.get("pickup_full_address"),
        "pickupFullAddress": booking.get("pickup_full_address"),
        "pickup_area": booking.get("pickup_area"),
        "pickupArea": booking.get("pickup_area"),
        "pickup_city": booking.get("pickup_city"),
        "pickupCity": booking.get("pickup_city"),
        "pickup_state": booking.get("pickup_state"),
        "pickupState": booking.get("pickup_state"),
        "pickup_pincode": booking.get("pickup_pincode"),
        "pickupPincode": booking.get("pickup_pincode"),
        "pickup_contact_name": booking.get("pickup_contact_name"),
        "pickupContactName": booking.get("pickup_contact_name"),
        "pickup_phone": booking.get("pickup_phone"),
        "pickupPhone": booking.get("pickup_phone"),
        "pickup_date": booking.get("pickup_date"),
        "pickupDate": booking.get("pickup_date"),
        "pickup_time_window_from": booking.get("pickup_time_window_from"),
        "pickupTimeWindowFrom": booking.get("pickup_time_window_from"),
        "pickup_time_window_to": booking.get("pickup_time_window_to"),
        "pickupTimeWindowTo": booking.get("pickup_time_window_to"),
        "drop_full_address": booking.get("drop_full_address"),
        "dropFullAddress": booking.get("drop_full_address"),
        "drop_area": booking.get("drop_area"),
        "dropArea": booking.get("drop_area"),
        "drop_city": booking.get("drop_city"),
        "dropCity": booking.get("drop_city"),
        "drop_state": booking.get("drop_state"),
        "dropState": booking.get("drop_state"),
        "drop_pincode": booking.get("drop_pincode"),
        "dropPincode": booking.get("drop_pincode"),
        "receiver_name": booking.get("receiver_name"),
        "receiverName": booking.get("receiver_name"),
        "receiver_phone": booking.get("receiver_phone"),
        "receiverPhone": booking.get("receiver_phone"),
        "cargoWeight": booking.get("cargoWeight"),
        "weight": booking.get("cargoWeight"),
        "cargoType": booking.get("cargoType"),
        "fragile": _to_bool(booking.get("fragile")),
        "helpers_required": _to_bool(booking.get("helpers_required")),
        "helpersRequired": _to_bool(booking.get("helpers_required")),
        "travelDate": booking.get("travelDate"),
        "status": booking.get("status"),
        "pickupMatchType": booking.get("pickupMatchType"),
        "pickupMatchDistanceKm": booking.get("pickupMatchDistanceKm"),
        "paymentStatus": booking.get("paymentStatus"),
        "totalAmount": booking.get("totalAmount"),
        "customerName": booking.get("customerName"),
        "customerEmail": booking.get("customerEmail"),
        "customerMobile": booking.get("customerMobile"),
        "trackingStage": tracking_snapshot.get("stage"),
        "trackingStatus": tracking_snapshot.get("status"),
        "trackingOnline": tracking_snapshot.get("isOnline"),
        "trackingLastSeenAt": tracking_snapshot.get("lastSeenAt"),
        "pickupLocation": tracking_snapshot.get("pickup"),
        "dropLocation": tracking_snapshot.get("drop"),
        "lastLocation": tracking_snapshot.get("lastLocation"),
        "trackingGoogleMapsUrl": tracking_snapshot.get("googleMapsUrl"),
        "trackingLink": tracking_obj.get("driverLink"),
        "bookingDate": booking.get("bookingDate"),
        "createdAt": booking.get("createdAt"),
    }


def _serialize_booking_for_admin(booking: Dict[str, Any]) -> Dict[str, Any]:
    tracking_obj = booking.get("tracking") if isinstance(booking.get("tracking"), dict) else {}
    tracking_snapshot = _build_tracking_snapshot(booking)
    return {
        "id": str(booking.get("_id")),
        "vehicleId": booking.get("vehicleId"),
        "vehicleNumber": booking.get("vehicleNumber"),
        "driverUserId": booking.get("driverUserId"),
        "driverName": booking.get("driverName"),
        "driverCompanyName": booking.get("driverCompanyName"),
        "customerUserId": booking.get("customerUserId"),
        "customerName": booking.get("customerName"),
        "customerEmail": booking.get("customerEmail"),
        "customerMobile": booking.get("customerMobile"),
        "route": booking.get("route"),
        "fromCity": booking.get("fromCity"),
        "toCity": booking.get("toCity"),
        "pickup_full_address": booking.get("pickup_full_address"),
        "pickup_area": booking.get("pickup_area"),
        "pickup_city": booking.get("pickup_city"),
        "pickup_state": booking.get("pickup_state"),
        "pickup_pincode": booking.get("pickup_pincode"),
        "pickup_contact_name": booking.get("pickup_contact_name"),
        "pickup_phone": booking.get("pickup_phone"),
        "pickup_date": booking.get("pickup_date"),
        "pickup_time_window_from": booking.get("pickup_time_window_from"),
        "pickup_time_window_to": booking.get("pickup_time_window_to"),
        "drop_full_address": booking.get("drop_full_address"),
        "drop_area": booking.get("drop_area"),
        "drop_city": booking.get("drop_city"),
        "drop_state": booking.get("drop_state"),
        "drop_pincode": booking.get("drop_pincode"),
        "receiver_name": booking.get("receiver_name"),
        "receiver_phone": booking.get("receiver_phone"),
        "cargoWeight": booking.get("cargoWeight"),
        "cargoType": booking.get("cargoType"),
        "fragile": _to_bool(booking.get("fragile")),
        "helpers_required": _to_bool(booking.get("helpers_required")),
        "totalAmount": booking.get("totalAmount"),
        "status": booking.get("status"),
        "pickupMatchType": booking.get("pickupMatchType"),
        "pickupMatchDistanceKm": booking.get("pickupMatchDistanceKm"),
        "trackingStage": tracking_snapshot.get("stage"),
        "trackingOnline": tracking_snapshot.get("isOnline"),
        "trackingLastSeenAt": tracking_snapshot.get("lastSeenAt"),
        "trackingLink": tracking_obj.get("driverLink"),
        "paymentStatus": booking.get("paymentStatus"),
        "bookingDate": booking.get("bookingDate"),
        "travelDate": booking.get("travelDate"),
        "assignedAt": booking.get("assignedAt"),
        "createdAt": booking.get("createdAt"),
    }


def _serialize_user_for_admin(user: Dict[str, Any]) -> Dict[str, Any]:
    role = _normalize_account_role(user.get("role"))
    return {
        "id": str(user.get("_id")),
        "name": user.get("name"),
        "email": user.get("email"),
        "mobile": user.get("mobile"),
        "role": role,
        "driverProfileStatus": user.get("driverProfileStatus"),
        "customerProfileStatus": user.get("customerProfileStatus"),
        "createdAt": _to_iso(user.get("createdAt")),
        "updatedAt": _to_iso(user.get("updatedAt")),
    }


async def _get_user_by_id(user_id: str) -> Optional[Dict[str, Any]]:
    object_id = _safe_object_id(user_id)
    if object_id is None:
        return None
    return await users_collection.find_one({"_id": object_id})


async def _set_agency_profile_status(user_id: str, status: str) -> None:
    object_id = _safe_object_id(user_id)
    if object_id is None:
        return
    await users_collection.update_one(
        {"_id": object_id},
        {"$set": {"driverProfileStatus": status, "updatedAt": datetime.utcnow()}},
    )


async def _set_customer_profile_status(user_id: str, status: str) -> None:
    object_id = _safe_object_id(user_id)
    if object_id is None:
        return
    await users_collection.update_one(
        {"_id": object_id},
        {"$set": {"customerProfileStatus": status, "updatedAt": datetime.utcnow()}},
    )


def _validate_agency_profile_form(form_data: Dict[str, Any]) -> None:
    for field_name in AGENCY_PROFILE_REQUIRED_FIELDS:
        value = form_data.get(field_name)
        if isinstance(value, str):
            if not _clean(value):
                raise HTTPException(status_code=400, detail=f"{field_name} is required")
        elif value is None:
            raise HTTPException(status_code=400, detail=f"{field_name} is required")

    try:
        experience = int(form_data.get("experience", 0))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="experience must be a valid number") from None

    if experience < 0 or experience > 60:
        raise HTTPException(status_code=400, detail="experience must be between 0 and 60")


def _validate_agency_documents(documents: Dict[str, Optional[Dict[str, Any]]]) -> None:
    for key in AGENCY_PROFILE_REQUIRED_DOCUMENTS:
        document = documents.get(key)
        if not isinstance(document, dict):
            raise HTTPException(status_code=400, detail=f"{key} document is required")
        has_reference = (
            bool(_clean(document.get("dataUrl")))
            or bool(_extract_document_file_id(document))
        )
        if not has_reference:
            raise HTTPException(status_code=400, detail=f"{key} document is required")
        try:
            size = int(document.get("size") or 0)
        except (TypeError, ValueError):
            size = 0
        if size > 5 * 1024 * 1024:
            raise HTTPException(status_code=400, detail=f"{key} file is too large")


def _validate_customer_profile_form(form_data: Dict[str, Any]) -> str:
    for field_name in CUSTOMER_PROFILE_REQUIRED_FIELDS:
        value = form_data.get(field_name)
        if isinstance(value, str):
            if not _clean(value):
                raise HTTPException(status_code=400, detail=f"{field_name} is required")
        elif value is None:
            raise HTTPException(status_code=400, detail=f"{field_name} is required")

    user_type = _clean(str(form_data.get("userType") or "")).lower()
    if user_type not in {"individual", "business"}:
        raise HTTPException(status_code=400, detail="userType must be individual or business")

    if user_type == "business":
        for field_name in ("businessName", "businessAddress"):
            value = form_data.get(field_name)
            if isinstance(value, str):
                if not _clean(value):
                    raise HTTPException(status_code=400, detail=f"{field_name} is required")
            elif value is None:
                raise HTTPException(status_code=400, detail=f"{field_name} is required")

    return user_type


def _validate_customer_documents(
    user_type: str,
    documents: Dict[str, Optional[Dict[str, Any]]],
) -> None:
    for key in ("aadhaarDocument", "panDocument"):
        document = documents.get(key)
        if not isinstance(document, dict):
            raise HTTPException(status_code=400, detail=f"{key} is required")
        has_reference = (
            bool(_clean(document.get("dataUrl")))
            or bool(_extract_document_file_id(document))
        )
        if not has_reference:
            raise HTTPException(status_code=400, detail=f"{key} is required")

    if user_type == "business":
        document = documents.get("businessDocument")
        if not isinstance(document, dict):
            raise HTTPException(status_code=400, detail="businessDocument is required")
        has_reference = (
            bool(_clean(document.get("dataUrl")))
            or bool(_extract_document_file_id(document))
        )
        if not has_reference:
            raise HTTPException(status_code=400, detail="businessDocument is required")

    for key, document in documents.items():
        if not isinstance(document, dict):
            continue
        try:
            size = int(document.get("size") or 0)
        except (TypeError, ValueError):
            size = 0

        max_size = 10 * 1024 * 1024 if key == "businessDocument" else 5 * 1024 * 1024
        if size > max_size:
            raise HTTPException(status_code=400, detail=f"{key} file is too large")


async def _ensure_customer_is_verified(
    customer_user_id: str,
    customer_email: Optional[str] = None,
) -> Dict[str, Any]:
    context = await _resolve_customer_profile_context(
        customer_user_id,
        customer_email,
        include_profile=False,
        include_documents=False,
        include_document_data=False,
    )
    if context.get("status") != "approved":
        raise HTTPException(
            status_code=403,
            detail="Complete your profile details and wait for admin approval before booking transport",
        )
    return context.get("profile") or {}


async def _ensure_agency_is_verified(
    driver_user_id: str,
    driver_email: Optional[str] = None,
) -> Dict[str, Any]:
    context = await _resolve_agency_profile_context(
        driver_user_id,
        driver_email,
        include_profile=False,
        include_documents=False,
        include_document_data=False,
    )
    if context.get("status") != "approved":
        raise HTTPException(
            status_code=403,
            detail="Complete your profile details and wait for admin approval before adding transport",
        )
    return context.get("profile") or {}


def _normalize_vehicle_payload(raw_data: Dict[str, Any]) -> Dict[str, Any]:
    normalized: Dict[str, Any] = {}

    required_string_fields = [
        "vehicleNumber",
        "driverName",
        "driverNumber",
        "driverLicenseNumber",
    ]
    for field_name in required_string_fields:
        value = _clean(str(raw_data.get(field_name) or ""))
        if not value:
            raise HTTPException(status_code=400, detail=f"{field_name} is required")
        normalized[field_name] = value

    numeric_fields = ["loadCapacity", "price", "availableSpace"]
    for field_name in numeric_fields:
        value = _to_int(raw_data.get(field_name), default=-1)
        if value <= 0:
            raise HTTPException(status_code=400, detail=f"{field_name} must be greater than 0")
        normalized[field_name] = value
    if normalized["availableSpace"] > normalized["loadCapacity"]:
        normalized["availableSpace"] = normalized["loadCapacity"]

    truck_type_input = _clean(
        str(
            raw_data.get("truckType")
            or raw_data.get("truck_type")
            or raw_data.get("vehicleType")
            or ""
        ).lower()
    )
    normalized_truck_type = TRUCK_TYPE_ALIASES.get(truck_type_input or "", truck_type_input or "")
    if not normalized_truck_type:
        raise HTTPException(status_code=400, detail="truckType is required")
    if normalized_truck_type not in TRUCK_TYPE_OPTIONS:
        raise HTTPException(
            status_code=400,
            detail="truckType must be one of: mini, pickup, 14ft, 17ft, 22ft, trailer",
        )
    normalized["truckType"] = normalized_truck_type
    # Keep legacy key so old UI payload/render paths still work.
    normalized["vehicleType"] = normalized_truck_type

    operating_cities = _parse_operating_cities(
        raw_data.get("operatingCities") or raw_data.get("operating_cities")
    )
    if not operating_cities:
        legacy_source = _clean(str(raw_data.get("source") or ""))
        legacy_destination = _clean(str(raw_data.get("destination") or ""))
        operating_cities = [value for value in [legacy_source, legacy_destination] if value]
    if not operating_cities:
        raise HTTPException(status_code=400, detail="operatingCities is required")
    normalized["operatingCities"] = operating_cities
    normalized["operating_cities"] = operating_cities
    operating_states = _parse_operating_states(
        raw_data.get("operatingStates") or raw_data.get("operating_states")
    )
    normalized["operatingStates"] = operating_states
    normalized["operating_states"] = operating_states

    last_known_lat_raw = (
        raw_data.get("lastKnownLat")
        if raw_data.get("lastKnownLat") is not None
        else raw_data.get("last_known_lat")
    )
    last_known_lng_raw = (
        raw_data.get("lastKnownLng")
        if raw_data.get("lastKnownLng") is not None
        else raw_data.get("last_known_lng")
    )
    if last_known_lat_raw is not None or last_known_lng_raw is not None:
        parsed_last_known_lat = _parse_coordinate(last_known_lat_raw)
        parsed_last_known_lng = _parse_coordinate(last_known_lng_raw)
        has_last_known_coords = (
            parsed_last_known_lat is not None
            and parsed_last_known_lng is not None
            and -90.0 <= parsed_last_known_lat <= 90.0
            and -180.0 <= parsed_last_known_lng <= 180.0
        )
        if has_last_known_coords:
            normalized["lastKnownLat"] = round(parsed_last_known_lat, 7)
            normalized["lastKnownLng"] = round(parsed_last_known_lng, 7)
            normalized["last_known_lat"] = round(parsed_last_known_lat, 7)
            normalized["last_known_lng"] = round(parsed_last_known_lng, 7)

    available_from = _normalize_date_string(
        raw_data.get("availableFromDate")
        or raw_data.get("available_from_date")
        or raw_data.get("date"),
        "availableFromDate",
        required=True,
    )
    available_until = _normalize_date_string(
        raw_data.get("availableUntilDate") or raw_data.get("available_until_date"),
        "availableUntilDate",
        required=False,
    )
    if available_from and available_until:
        from_date = _parse_date_value(available_from)
        until_date = _parse_date_value(available_until)
        if from_date and until_date and until_date < from_date:
            raise HTTPException(
                status_code=400,
                detail="availableUntilDate must be on or after availableFromDate",
            )

    normalized["availableFromDate"] = available_from
    normalized["available_from_date"] = available_from
    normalized["availableUntilDate"] = available_until
    normalized["available_until_date"] = available_until

    # Keep legacy route/time fields optional for backwards compatibility with old records.
    legacy_source = _clean(str(raw_data.get("source") or ""))
    legacy_destination = _clean(str(raw_data.get("destination") or ""))
    normalized["source"] = legacy_source or operating_cities[0]
    normalized["destination"] = legacy_destination or operating_cities[-1]
    normalized["date"] = _clean(str(raw_data.get("date") or "")) or available_from
    normalized["time"] = _clean(str(raw_data.get("time") or "")) or "09:00"

    status = _clean(str(raw_data.get("status") or "active").lower()) or "active"
    if status not in {"active", "cancelled", "unavailable"}:
        status = "active"
    if normalized["availableSpace"] <= 0 and status == "active":
        status = "unavailable"
    normalized["status"] = status
    return normalized


@app.on_event("startup")
async def ensure_indexes() -> None:
    global client
    global db
    global users_collection
    global vehicles_collection
    global trips_collection
    global bookings_collection
    global agency_profiles_collection
    global customer_profiles_collection
    global complaints_collection
    global profile_documents_bucket
    global tracking_monitor_task

    if client is None:
        client = motor.motor_asyncio.AsyncIOMotorClient(MONGO_URI)
        db = client.cargomateDB
        users_collection = db.users
        vehicles_collection = db.vehicles
        trips_collection = db.trips
        bookings_collection = db.bookings
        collection_names = set(await db.list_collection_names())
        if "driver_profiles" in collection_names and "agency_profiles" not in collection_names:
            try:
                await db.driver_profiles.rename("agency_profiles")
            except Exception as exc:
                logger.warning("Could not rename driver_profiles to agency_profiles: %s", exc)
            else:
                collection_names.discard("driver_profiles")
                collection_names.add("agency_profiles")

        agency_profiles_collection = (
            db.agency_profiles
            if "agency_profiles" in collection_names
            else db.driver_profiles
        )
        if "agency_profiles" in collection_names and "driver_profiles" in collection_names:
            try:
                agency_count = await db.agency_profiles.estimated_document_count()
                legacy_count = await db.driver_profiles.estimated_document_count()
                if agency_count == 0 and legacy_count > 0:
                    agency_profiles_collection = db.driver_profiles
            except Exception as exc:
                logger.warning("Could not inspect legacy agency profile collections: %s", exc)
        customer_profiles_collection = db.customer_profiles
        complaints_collection = db.complaints
        profile_documents_bucket = motor.motor_asyncio.AsyncIOMotorGridFSBucket(
            db,
            bucket_name=PROFILE_DOCUMENT_BUCKET,
        )
        try:
            await users_collection.update_many(
                {"role": "driver"},
                {"$set": {"role": "agency", "updatedAt": datetime.utcnow()}},
            )
        except Exception as exc:
            logger.warning("Could not migrate legacy user roles to agency: %s", exc)

    index_tasks = [
        ("users.email(unique)", users_collection.create_index("email", unique=True)),
        ("agency_profiles.driverUserId", agency_profiles_collection.create_index("driverUserId")),
        ("agency_profiles.driverEmail", agency_profiles_collection.create_index("driverEmail")),
        ("agency_profiles.verificationStatus", agency_profiles_collection.create_index("verificationStatus")),
        ("agency_profiles.updatedAt", agency_profiles_collection.create_index("updatedAt")),
        ("customer_profiles.customerUserId", customer_profiles_collection.create_index("customerUserId")),
        ("customer_profiles.customerEmail", customer_profiles_collection.create_index("customerEmail")),
        ("customer_profiles.verificationStatus", customer_profiles_collection.create_index("verificationStatus")),
        ("customer_profiles.updatedAt", customer_profiles_collection.create_index("updatedAt")),
        ("vehicles.driverUserId_createdAt", vehicles_collection.create_index([("driverUserId", 1), ("createdAt", -1)])),
        ("vehicles.search_status", vehicles_collection.create_index([("status", 1), ("source", 1), ("destination", 1), ("date", 1)])),
        (
            "vehicles.capacity_marketplace_lookup",
            vehicles_collection.create_index(
                [("status", 1), ("operatingCities", 1), ("availableFromDate", 1), ("availableUntilDate", 1), ("availableSpace", 1)]
            ),
        ),
        ("vehicles.availableSpace", vehicles_collection.create_index("availableSpace")),
        ("bookings.customerUserId_createdAt", bookings_collection.create_index([("customerUserId", 1), ("createdAt", -1)])),
        ("bookings.driverUserId_createdAt", bookings_collection.create_index([("driverUserId", 1), ("createdAt", -1)])),
        ("bookings.status", bookings_collection.create_index("status")),
        ("bookings.tracking.stage", bookings_collection.create_index("tracking.stage")),
        ("bookings.tracking.lastSeenAt", bookings_collection.create_index("tracking.lastSeenAt")),
        ("complaints.status_createdAt", complaints_collection.create_index([("status", 1), ("createdAt", -1)])),
        ("complaints.type_createdAt", complaints_collection.create_index([("type", 1), ("createdAt", -1)])),
        ("complaints.bookingId_createdAt", complaints_collection.create_index([("bookingId", 1), ("createdAt", -1)])),
    ]

    for index_name, index_future in index_tasks:
        try:
            await index_future
        except Exception as exc:
            # Do not block API startup if index creation fails on existing data.
            if isinstance(exc, OperationFailure) and getattr(exc, "code", None) in {85, 86}:
                logger.info("Index %s already exists with an equivalent/conflicting spec", index_name)
            else:
                logger.warning("Could not create index %s: %s", index_name, exc)

    try:
        await _reconcile_all_vehicle_capacity_status()
    except Exception as exc:
        logger.warning("Could not reconcile vehicle capacity/status: %s", exc)

    if tracking_monitor_task is None or tracking_monitor_task.done():
        tracking_monitor_task = asyncio.create_task(_tracking_offline_monitor())


@app.on_event("shutdown")
async def close_mongo_connection() -> None:
    global client
    global tracking_monitor_task
    if tracking_monitor_task is not None:
        tracking_monitor_task.cancel()
        try:
            await tracking_monitor_task
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.warning("Tracking monitor shutdown failed: %s", exc)
        tracking_monitor_task = None
    if client is not None:
        client.close()
        client = None


def _build_google_address_from_components(components: Any) -> Dict[str, str]:
    if not isinstance(components, list):
        return {}

    component_map: Dict[str, str] = {}
    for component in components:
        if not isinstance(component, dict):
            continue
        long_name = _clean(str(component.get("long_name") or ""))
        if not long_name:
            continue
        raw_types = component.get("types")
        if not isinstance(raw_types, list):
            continue
        for raw_type in raw_types:
            normalized_type = _clean(str(raw_type or "").lower())
            if normalized_type and normalized_type not in component_map:
                component_map[normalized_type] = long_name

    city = (
        component_map.get("locality")
        or component_map.get("postal_town")
        or component_map.get("administrative_area_level_3")
        or component_map.get("administrative_area_level_2")
    )
    state = component_map.get("administrative_area_level_1")
    area = (
        component_map.get("sublocality_level_1")
        or component_map.get("sublocality")
        or component_map.get("neighborhood")
    )
    district = component_map.get("administrative_area_level_3") or component_map.get("administrative_area_level_2")
    pincode = _normalize_pincode(component_map.get("postal_code"))

    parsed_address = {
        "city": city,
        "town": city,
        "state": state,
        "postcode": pincode,
        "suburb": area,
        "county": component_map.get("administrative_area_level_2"),
        "state_district": district,
    }
    return {key: value for key, value in parsed_address.items() if _clean(str(value or ""))}


@app.get("/api/utils/google/places/autocomplete")
@app.get("/utils/google/places/autocomplete")
async def proxy_google_places_autocomplete(
    q: str = Query(..., min_length=2, max_length=300),
    limit: int = Query(default=5, ge=1, le=10),
    country: str = Query(default="in"),
):
    normalized_query = _clean(q)
    if not normalized_query:
        return []
    if not _google_maps_configured():
        raise HTTPException(status_code=503, detail=_google_maps_missing_key_message())

    normalized_country = (_clean(country.lower() if country else None) or "in")[:2]
    request_url = "https://maps.googleapis.com/maps/api/place/autocomplete/json"
    request_params = {
        "input": normalized_query,
        "types": "geocode",
        "components": f"country:{normalized_country}",
        "language": "en",
        "key": GOOGLE_MAPS_API_KEY,
    }

    try:
        async with httpx.AsyncClient(timeout=MAPS_PROXY_TIMEOUT_SECONDS) as client_session:
            upstream_response = await client_session.get(
                request_url,
                params=request_params,
                headers={
                    "Accept": "application/json",
                    "Accept-Language": "en",
                    "User-Agent": "CargoMate/2026 Google-Places-Autocomplete",
                },
            )
    except Exception:
        return []

    if upstream_response.status_code >= 400:
        return []

    try:
        payload = upstream_response.json()
    except Exception:
        return []

    if not isinstance(payload, dict):
        return []
    status = _clean(str(payload.get("status") or ""))
    if status in {"REQUEST_DENIED", "INVALID_REQUEST", "OVER_DAILY_LIMIT"}:
        error_message = _clean(str(payload.get("error_message") or ""))
        detail = error_message or f"Google Places Autocomplete failed with status {status}"
        raise HTTPException(status_code=502, detail=detail)
    if status not in {"OK", "ZERO_RESULTS"}:
        return []

    predictions = payload.get("predictions")
    if not isinstance(predictions, list):
        return []

    suggestions: List[Dict[str, str]] = []
    for prediction in predictions[:limit]:
        if not isinstance(prediction, dict):
            continue
        place_id = _clean(str(prediction.get("place_id") or ""))
        label = _clean(str(prediction.get("description") or ""))
        if not place_id or not label:
            continue
        suggestions.append(
            {
                "place_id": place_id,
                "description": label,
            }
        )
    return suggestions


@app.get("/api/utils/google/places/details")
@app.get("/utils/google/places/details")
async def proxy_google_place_details(
    placeId: str = Query(..., min_length=2, max_length=300),
):
    if not _google_maps_configured():
        raise HTTPException(status_code=503, detail=_google_maps_missing_key_message())

    normalized_place_id = _clean(placeId)
    if not normalized_place_id:
        raise HTTPException(status_code=400, detail="placeId is required")

    request_url = "https://maps.googleapis.com/maps/api/place/details/json"
    request_params = {
        "place_id": normalized_place_id,
        "fields": "place_id,formatted_address,name,geometry,address_component",
        "language": "en",
        "key": GOOGLE_MAPS_API_KEY,
    }

    try:
        async with httpx.AsyncClient(timeout=MAPS_PROXY_TIMEOUT_SECONDS) as client_session:
            upstream_response = await client_session.get(
                request_url,
                params=request_params,
                headers={
                    "Accept": "application/json",
                    "Accept-Language": "en",
                    "User-Agent": "CargoMate/2026 Google-Places-Details",
                },
            )
    except Exception:
        raise HTTPException(status_code=502, detail="Unable to resolve place details") from None

    if upstream_response.status_code >= 400:
        raise HTTPException(status_code=502, detail="Unable to resolve place details")

    try:
        payload = upstream_response.json()
    except Exception:
        raise HTTPException(status_code=502, detail="Invalid place details response") from None

    if not isinstance(payload, dict):
        raise HTTPException(status_code=404, detail="Place details not found")
    status = _clean(str(payload.get("status") or ""))
    if status in {"REQUEST_DENIED", "INVALID_REQUEST", "OVER_DAILY_LIMIT"}:
        error_message = _clean(str(payload.get("error_message") or ""))
        detail = error_message or f"Google Place Details failed with status {status}"
        raise HTTPException(status_code=502, detail=detail)
    if status != "OK":
        raise HTTPException(status_code=404, detail="Place details not found")

    result = payload.get("result")
    if not isinstance(result, dict):
        raise HTTPException(status_code=404, detail="Place details not found")

    geometry = result.get("geometry") if isinstance(result.get("geometry"), dict) else {}
    raw_location = geometry.get("location") if isinstance(geometry.get("location"), dict) else {}
    location = _normalize_google_location(raw_location)
    if location is None:
        raise HTTPException(status_code=404, detail="Place geometry not available")

    label = _clean(result.get("formatted_address")) or _clean(result.get("name")) or normalized_place_id
    address_components = result.get("address_components") if isinstance(result.get("address_components"), list) else []
    return {
        "place_id": normalized_place_id,
        "label": label,
        "lat": location["lat"],
        "lng": location["lng"],
        "address": _build_google_address_from_components(address_components),
    }


# ======================================
# AUTH APIs (auth.controller.js)
# ======================================

@app.post("/api/auth/register")
async def register(user: RegisterModel):
    name = _clean(user.name)
    email = _clean(user.email.lower() if user.email else None)
    mobile = _clean(user.mobile)
    role = _clean(user.role.lower() if user.role else None)

    if not name or not email or not mobile or not user.password or not user.confirmPassword or not role:
        raise HTTPException(status_code=400, detail="Please fill in all required fields")

    if user.password != user.confirmPassword:
        raise HTTPException(status_code=400, detail="Passwords do not match")

    allowed_roles = {"agency", "driver", "customer", "admin", "user"}
    if role not in allowed_roles:
        raise HTTPException(status_code=400, detail="Invalid role")
    role = _normalize_account_role(role)

    existing_user = await users_collection.find_one({"email": email})
    if existing_user:
        raise HTTPException(status_code=400, detail="User already exists")

    hashed_password = bcrypt.hashpw(user.password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

    new_user = {
        "name": name,
        "email": email,
        "mobile": mobile,
        "password": hashed_password,
        "role": role,
        "driverProfileStatus": "not_submitted" if role == "agency" else None,
        "customerProfileStatus": "not_submitted" if role == "customer" else None,
        "createdAt": datetime.utcnow(),
    }

    try:
        result = await users_collection.insert_one(new_user)
    except DuplicateKeyError:
        raise HTTPException(status_code=400, detail="User already exists") from None

    return {"message": "User registered successfully", "userId": str(result.inserted_id)}


@app.post("/api/auth/login")
async def login(login_request: LoginModel):
    email = _clean(login_request.email.lower() if login_request.email else None)
    if not email or not login_request.password:
        raise HTTPException(status_code=400, detail="Email and password are required")

    user = await users_collection.find_one({"email": email})
    if not user:
        raise HTTPException(status_code=400, detail="Invalid credentials")

    stored_password = user.get("password", "")
    if isinstance(stored_password, str):
        stored_password = stored_password.encode("utf-8")
    elif not isinstance(stored_password, bytes):
        stored_password = str(stored_password).encode("utf-8")

    if not bcrypt.checkpw(login_request.password.encode("utf-8"), stored_password):
        raise HTTPException(status_code=400, detail="Invalid credentials")

    role = _normalize_account_role(user.get("role", "user"))
    user_id = str(user["_id"])
    if user.get("role") != role:
        await users_collection.update_one(
            {"_id": user["_id"]},
            {"$set": {"role": role, "updatedAt": datetime.utcnow()}},
        )
    token = _create_access_token({"sub": user_id, "email": email, "role": role})

    return {
        "message": "Login successful",
        "token": token,
        "userId": user_id,
        "role": role,
        "driverProfileStatus": user.get("driverProfileStatus"),
        "customerProfileStatus": user.get("customerProfileStatus"),
    }


@app.post("/api/admin/login")
async def admin_login(login_request: AdminLoginModel):
    email = _clean(login_request.email.lower() if login_request.email else None)
    password = (login_request.password or "").strip()

    if not email or not password:
        raise HTTPException(status_code=400, detail="Email and password are required")

    if email != ADMIN_EMAIL or password != ADMIN_PASSWORD:
        raise HTTPException(status_code=401, detail="Invalid admin credentials")

    admin_user_id = "admin-static-user"
    permissions = [
        "admin:users",
        "admin:agencies",
        "admin:vehicles",
        "admin:complaints",
        "admin:analytics",
    ]
    token = _create_access_token(
        {
            "sub": admin_user_id,
            "email": ADMIN_EMAIL,
            "role": "admin",
            "permissions": permissions,
        }
    )

    return {
        "message": "Admin login successful",
        "token": token,
        "userId": admin_user_id,
        "role": "admin",
        "email": ADMIN_EMAIL,
        "name": ADMIN_DISPLAY_NAME,
        "permissions": permissions,
    }


@app.get("/api/admin/session")
async def admin_session(authorization: Optional[str] = Header(default=None)):
    payload = _require_admin_payload(authorization)

    return {
        "message": "Admin session valid",
        "userId": payload.get("sub", "admin-static-user"),
        "role": payload.get("role", "admin"),
        "email": payload.get("email", ADMIN_EMAIL),
        "permissions": payload.get("permissions", []),
    }


@app.get("/api/admin/dashboard/overview")
async def admin_dashboard_overview(authorization: Optional[str] = Header(default=None)):
    _require_admin_payload(authorization)

    total_users = await users_collection.count_documents({})
    active_vehicles = await vehicles_collection.count_documents({"status": "active"})
    pending_driver_verifications = await agency_profiles_collection.count_documents(
        {"verificationStatus": "pending"}
    )
    pending_customer_verifications = await customer_profiles_collection.count_documents(
        {"verificationStatus": "pending"}
    )
    pending_verifications = pending_driver_verifications + pending_customer_verifications

    revenue_aggregate = await vehicles_collection.aggregate(
        [
            {
                "$group": {
                    "_id": None,
                    "total": {
                        "$sum": {
                            "$convert": {
                                "input": "$price",
                                "to": "double",
                                "onError": 0,
                                "onNull": 0,
                            }
                        }
                    },
                }
            }
        ]
    ).to_list(length=1)
    total_revenue = float(revenue_aggregate[0].get("total", 0.0)) if revenue_aggregate else 0.0

    monthly_data: List[Dict[str, Any]] = []
    for window in _last_n_month_windows(6):
        start = window["start"]
        end = window["end"]

        users_count = await users_collection.count_documents(
            {"createdAt": {"$gte": start, "$lt": end}}
        )

        vehicles_cursor = vehicles_collection.find(
            {"createdAt": {"$gte": start, "$lt": end}},
            {"price": 1},
        )
        vehicles_in_month = await vehicles_cursor.to_list(length=10000)
        vehicles_count = len(vehicles_in_month)
        revenue_month = round(
            sum(_to_float(vehicle.get("price")) for vehicle in vehicles_in_month),
            2,
        )

        monthly_data.append(
            {
                "month": start.strftime("%b"),
                "users": users_count,
                "vehicles": vehicles_count,
                "revenue": revenue_month,
            }
        )

    previous_month_data = monthly_data[-2] if len(monthly_data) > 1 else monthly_data[-1]
    current_month_data = monthly_data[-1] if monthly_data else {"users": 0, "vehicles": 0, "revenue": 0}

    users_change = _percent_change(current_month_data.get("users", 0), previous_month_data.get("users", 0))
    vehicles_change = _percent_change(
        current_month_data.get("vehicles", 0), previous_month_data.get("vehicles", 0)
    )
    revenue_change = _percent_change(
        current_month_data.get("revenue", 0), previous_month_data.get("revenue", 0)
    )

    profiles_count_pipeline = [
        {"$group": {"_id": "$verificationStatus", "count": {"$sum": 1}}},
    ]
    driver_profile_counts_result = await agency_profiles_collection.aggregate(
        profiles_count_pipeline
    ).to_list(length=10)
    customer_profile_counts_result = await customer_profiles_collection.aggregate(
        profiles_count_pipeline
    ).to_list(length=10)
    profile_counts: Dict[str, int] = {}
    for item in driver_profile_counts_result:
        key = item.get("_id") or "pending"
        profile_counts[key] = profile_counts.get(key, 0) + int(item.get("count", 0))
    for item in customer_profile_counts_result:
        key = item.get("_id") or "pending"
        profile_counts[key] = profile_counts.get(key, 0) + int(item.get("count", 0))

    status_distribution = [
        {
            "name": "Approved",
            "value": profile_counts.get("approved", 0),
            "color": "#10b981",
        },
        {
            "name": "Pending",
            "value": profile_counts.get("pending", 0),
            "color": "#f59e0b",
        },
        {
            "name": "Rejected",
            "value": profile_counts.get("rejected", 0),
            "color": "#ef4444",
        },
    ]

    user_events = await users_collection.find(
        {},
        {"name": 1, "role": 1, "createdAt": 1},
    ).sort("createdAt", -1).to_list(length=8)

    vehicle_events = await vehicles_collection.find(
        {},
        {"driverName": 1, "vehicleNumber": 1, "createdAt": 1},
    ).sort("createdAt", -1).to_list(length=8)

    profile_events = await agency_profiles_collection.find(
        {},
        {"driverName": 1, "verificationStatus": 1, "submittedAt": 1, "reviewedAt": 1, "updatedAt": 1},
    ).sort("updatedAt", -1).to_list(length=8)
    customer_profile_events = await customer_profiles_collection.find(
        {},
        {"customerName": 1, "verificationStatus": 1, "submittedAt": 1, "reviewedAt": 1, "updatedAt": 1},
    ).sort("updatedAt", -1).to_list(length=8)

    recent_activity_events: List[Dict[str, Any]] = []

    for user in user_events:
        timestamp = user.get("createdAt")
        if not isinstance(timestamp, datetime):
            continue
        actor = user.get("name") or "User"
        role = _normalize_account_role(user.get("role") or "user")
        recent_activity_events.append(
            {
                "id": f"user-{user.get('_id')}",
                "user": actor,
                "action": f"New {role} registered",
                "time": _time_ago(timestamp),
                "type": "info",
                "avatar": _to_initials(actor),
                "timestamp": timestamp,
            }
        )

    for vehicle in vehicle_events:
        timestamp = vehicle.get("createdAt")
        if not isinstance(timestamp, datetime):
            continue
        actor = vehicle.get("driverName") or "Driver"
        plate = vehicle.get("vehicleNumber") or "vehicle"
        recent_activity_events.append(
            {
                "id": f"vehicle-{vehicle.get('_id')}",
                "user": actor,
                "action": f"New transport added ({plate})",
                "time": _time_ago(timestamp),
                "type": "success",
                "avatar": _to_initials(actor),
                "timestamp": timestamp,
            }
        )

    for profile in profile_events:
        timestamp = profile.get("reviewedAt") or profile.get("submittedAt") or profile.get("updatedAt")
        if not isinstance(timestamp, datetime):
            continue

        actor = profile.get("driverName") or "Agency"
        verification_status = profile.get("verificationStatus")
        if verification_status == "approved":
            action = "Agency profile approved"
            event_type = "success"
        elif verification_status == "rejected":
            action = "Agency profile rejected"
            event_type = "warning"
        else:
            action = "Agency profile submitted for verification"
            event_type = "info"

        recent_activity_events.append(
            {
                "id": f"profile-{profile.get('_id')}",
                "user": actor,
                "action": action,
                "time": _time_ago(timestamp),
                "type": event_type,
                "avatar": _to_initials(actor),
                "timestamp": timestamp,
            }
        )

    for profile in customer_profile_events:
        timestamp = profile.get("reviewedAt") or profile.get("submittedAt") or profile.get("updatedAt")
        if not isinstance(timestamp, datetime):
            continue

        actor = profile.get("customerName") or "Customer"
        verification_status = profile.get("verificationStatus")
        if verification_status == "approved":
            action = "Customer profile approved"
            event_type = "success"
        elif verification_status == "rejected":
            action = "Customer profile rejected"
            event_type = "warning"
        else:
            action = "Customer profile submitted for verification"
            event_type = "info"

        recent_activity_events.append(
            {
                "id": f"customer-profile-{profile.get('_id')}",
                "user": actor,
                "action": action,
                "time": _time_ago(timestamp),
                "type": event_type,
                "avatar": _to_initials(actor),
                "timestamp": timestamp,
            }
        )

    recent_activity = sorted(
        recent_activity_events,
        key=lambda event: event.get("timestamp") or datetime.min,
        reverse=True,
    )[:10]

    for event in recent_activity:
        event.pop("timestamp", None)

    return {
        "stats": [
            {
                "id": "total_users",
                "title": "Total Users",
                "value": total_users,
                "change": users_change.get("change", 0.0),
                "trend": users_change.get("trend", "up"),
            },
            {
                "id": "active_vehicles",
                "title": "Active Vehicles",
                "value": active_vehicles,
                "change": vehicles_change.get("change", 0.0),
                "trend": vehicles_change.get("trend", "up"),
            },
            {
                "id": "total_revenue",
                "title": "Total Revenue",
                "value": round(total_revenue, 2),
                "change": revenue_change.get("change", 0.0),
                "trend": revenue_change.get("trend", "up"),
            },
            {
                "id": "pending_tasks",
                "title": "Pending Tasks",
                "value": pending_verifications,
                "change": 0.0,
                "trend": "down",
            },
        ],
        "monthlyData": monthly_data,
        "statusDistribution": status_distribution,
        "recentActivity": recent_activity,
    }


@app.get("/api/admin/users")
async def list_users_for_admin(
    role: str = Query(default="all"),
    limit: int = Query(default=200, ge=1, le=1000),
    authorization: Optional[str] = Header(default=None),
):
    _require_admin_payload(authorization)

    normalized_role = _clean(role.lower() if role else None) or "all"
    query: Dict[str, Any] = {}
    if normalized_role != "all":
        normalized_role = _normalize_account_role(normalized_role)
        if normalized_role == "agency":
            query["role"] = {"$in": ["agency", "driver"]}
        else:
            query["role"] = normalized_role

    cursor = users_collection.find(
        query,
        {
            "name": 1,
            "email": 1,
            "mobile": 1,
            "role": 1,
            "driverProfileStatus": 1,
            "customerProfileStatus": 1,
            "createdAt": 1,
            "updatedAt": 1,
        },
    ).sort("createdAt", -1).limit(limit)

    users = await cursor.to_list(length=limit)
    return {"count": len(users), "users": [_serialize_user_for_admin(user) for user in users]}


@app.get("/api/admin/vehicles")
async def list_vehicles_for_admin(
    status: str = Query(default="all"),
    limit: int = Query(default=200, ge=1, le=1000),
    authorization: Optional[str] = Header(default=None),
):
    _require_admin_payload(authorization)

    normalized_status = _clean(status.lower() if status else None) or "all"
    query: Dict[str, Any] = {}
    if normalized_status != "all":
        query["status"] = normalized_status

    cursor = vehicles_collection.find(query).sort("createdAt", -1).limit(limit)
    vehicles = await cursor.to_list(length=limit)
    return {"count": len(vehicles), "vehicles": [_serialize_vehicle(vehicle) for vehicle in vehicles]}


@app.get("/api/admin/transport-requests")
async def list_transport_requests_for_admin(
    status: str = Query(default="all"),
    limit: int = Query(default=500, ge=1, le=1000),
    authorization: Optional[str] = Header(default=None),
):
    _require_admin_payload(authorization)

    normalized_status = _clean(status.lower() if status else None) or "all"
    allowed_statuses = {"all", *BOOKING_STATUS_ALIASES.keys()}
    if normalized_status not in allowed_statuses:
        raise HTTPException(status_code=400, detail="Invalid status filter")

    query: Dict[str, Any] = {}
    if normalized_status != "all":
        query.update(_booking_status_query(normalized_status))

    cursor = bookings_collection.find(query).sort("createdAt", -1).limit(limit)
    bookings = await cursor.to_list(length=limit)

    return {
        "count": len(bookings),
        "requests": [_serialize_booking_for_admin(booking) for booking in bookings],
    }


@app.get("/api/admin/complaints")
async def list_complaints_for_admin(
    status: str = Query(default="all"),
    limit: int = Query(default=500, ge=1, le=1000),
    authorization: Optional[str] = Header(default=None),
):
    _require_admin_payload(authorization)

    normalized_status = _clean(status.lower() if status else None) or "all"
    if normalized_status not in {"all", *COMPLAINT_ALLOWED_STATUSES}:
        raise HTTPException(status_code=400, detail="Invalid complaint status filter")

    query: Dict[str, Any] = {"type": "booking_support"}
    if normalized_status != "all":
        query["status"] = normalized_status

    cursor = complaints_collection.find(query).sort("createdAt", -1).limit(limit)
    complaints = await cursor.to_list(length=limit)
    return {
        "count": len(complaints),
        "complaints": [_serialize_complaint(complaint) for complaint in complaints],
    }


@app.patch("/api/admin/complaints/{complaint_id}/solve")
async def solve_complaint_for_admin(
    complaint_id: str,
    authorization: Optional[str] = Header(default=None),
):
    _require_admin_payload(authorization)
    complaint_object_id = _parse_object_id(complaint_id, "complaint_id")
    existing = await complaints_collection.find_one({"_id": complaint_object_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Complaint not found")

    now_iso = datetime.utcnow().replace(microsecond=0).isoformat() + "Z"
    updated = await complaints_collection.find_one_and_update(
        {"_id": complaint_object_id},
        {
            "$set": {
                "status": "solved",
                "resolvedAt": now_iso,
                "updatedAt": now_iso,
                "resolvedBy": {
                    "role": "admin",
                    "name": ADMIN_DISPLAY_NAME or "Admin",
                    "email": ADMIN_EMAIL,
                },
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        raise HTTPException(status_code=500, detail="Unable to mark complaint as solved")

    return {
        "message": "Complaint marked as solved",
        "complaint": _serialize_complaint(updated),
    }


@app.get("/api/admin/documents/{document_id}")
async def stream_admin_document(
    document_id: str,
    authorization: Optional[str] = Header(default=None),
):
    _require_admin_payload(authorization)
    file_object_id = _parse_object_id(document_id, "document_id")

    try:
        grid_out = await profile_documents_bucket.open_download_stream(file_object_id)
    except Exception:
        raise HTTPException(status_code=404, detail="Document not found")

    filename = _clean_optional_text(grid_out.filename) or f"document-{document_id}"
    metadata = grid_out.metadata if isinstance(grid_out.metadata, dict) else {}
    content_type = _normalize_content_type(metadata.get("contentType")) or "application/octet-stream"
    headers = {
        "Content-Disposition": f'inline; filename="{filename}"',
        "Cache-Control": "private, max-age=300",
    }
    return StreamingResponse(
        _gridfs_stream_reader(grid_out),
        media_type=content_type,
        headers=headers,
    )


@app.get("/api/admin/users/{user_id}/review")
async def get_user_review_for_admin(
    user_id: str,
    authorization: Optional[str] = Header(default=None),
):
    _require_admin_payload(authorization)
    user_object_id = _parse_object_id(user_id, "user_id")

    user = await users_collection.find_one({"_id": user_object_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user_email = _clean(str(user.get("email") or "").lower())
    user_id_str = str(user_object_id)

    agency_profile = await _find_best_agency_profile(
        user_id_str,
        user_email,
        include_documents=True,
        include_document_data=True,
    )
    customer_profile = await _find_best_customer_profile(
        user_id_str,
        user_email,
        include_documents=True,
        include_document_data=True,
    )

    return {
        "user": _serialize_user_for_admin(user),
        "agencyProfile": (
            _serialize_agency_profile(
                agency_profile,
                include_documents=True,
                include_document_data=True,
            )
            if agency_profile
            else None
        ),
        # Backward compatibility for older admin clients.
        "driverProfile": (
            _serialize_agency_profile(
                agency_profile,
                include_documents=True,
                include_document_data=True,
            )
            if agency_profile
            else None
        ),
        "customerProfile": (
            _serialize_customer_profile(
                customer_profile,
                include_documents=True,
                include_document_data=True,
            )
            if customer_profile
            else None
        ),
    }


@app.get("/api/admin/transport-requests/{request_id}/review")
async def get_transport_request_review_for_admin(
    request_id: str,
    authorization: Optional[str] = Header(default=None),
):
    _require_admin_payload(authorization)
    request_object_id = _parse_object_id(request_id, "request_id")

    booking = await bookings_collection.find_one({"_id": request_object_id})
    if not booking:
        raise HTTPException(status_code=404, detail="Transport request not found")

    customer_user_id = _clean(str(booking.get("customerUserId") or ""))
    agency_user_id = _clean(str(booking.get("driverUserId") or ""))

    customer_user = await _get_user_by_id(customer_user_id) if customer_user_id else None
    agency_user = await _get_user_by_id(agency_user_id) if agency_user_id else None

    customer_email = _clean(
        str(
            booking.get("customerEmail")
            or (customer_user.get("email") if customer_user else "")
        ).lower()
    )
    agency_email = _clean(
        str(
            (agency_user.get("email") if agency_user else "")
            or booking.get("driverEmail")
            or ""
        ).lower()
    )

    agency_profile = None
    if agency_user_id or agency_email:
        agency_profile = await _find_best_agency_profile(
            agency_user_id or "",
            agency_email,
            include_documents=True,
            include_document_data=True,
        )

    customer_profile = None
    if customer_user_id or customer_email:
        customer_profile = await _find_best_customer_profile(
            customer_user_id or "",
            customer_email,
            include_documents=True,
            include_document_data=True,
        )

    return {
        "request": _serialize_booking_for_admin(booking),
        "agencyUser": _serialize_user_for_admin(agency_user) if agency_user else None,
        # Backward compatibility for older admin clients.
        "driverUser": _serialize_user_for_admin(agency_user) if agency_user else None,
        "customerUser": _serialize_user_for_admin(customer_user) if customer_user else None,
        "agencyProfile": (
            _serialize_agency_profile(
                agency_profile,
                include_documents=True,
                include_document_data=True,
            )
            if agency_profile
            else None
        ),
        # Backward compatibility for older admin clients.
        "driverProfile": (
            _serialize_agency_profile(
                agency_profile,
                include_documents=True,
                include_document_data=True,
            )
            if agency_profile
            else None
        ),
        "customerProfile": (
            _serialize_customer_profile(
                customer_profile,
                include_documents=True,
                include_document_data=True,
            )
            if customer_profile
            else None
        ),
    }


# ======================================
# AGENCY PROFILE APIs
# ======================================

@app.get("/api/agency/profile-status")
@app.get("/api/driver/profile-status")
async def get_agency_profile_status(authorization: Optional[str] = Header(default=None)):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))
    context = await _resolve_agency_profile_context(
        driver_user_id,
        payload.get("email"),
        include_profile=True,
        include_documents=False,
        include_document_data=False,
    )
    profile = context.get("profile")
    verification_status = context.get("status", "not_submitted")
    status_message_map = {
        "approved": "Profile verified. You can add new transport now.",
        "pending": "Profile submitted. Waiting for admin approval.",
        "rejected": "Profile rejected. Please update details and resubmit.",
        "not_submitted": "Complete your profile details to continue",
    }

    return {
        "profileSubmitted": verification_status != "not_submitted",
        "verificationStatus": verification_status,
        "canAddVehicle": verification_status == "approved",
        "message": status_message_map.get(verification_status, "Profile status available"),
        "reviewNote": profile.get("reviewNote") if profile else None,
        "submittedAt": _to_iso(profile.get("submittedAt")) if profile else None,
        "reviewedAt": _to_iso(profile.get("reviewedAt")) if profile else None,
    }


@app.get("/api/agency/documents/{document_id}")
@app.get("/api/driver/documents/{document_id}")
async def stream_agency_document(
    document_id: str,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))
    context = await _resolve_agency_profile_context(
        driver_user_id,
        payload.get("email"),
        include_profile=True,
        include_documents=True,
        include_document_data=False,
    )
    normalized_driver_email = context.get("email")
    profile = context.get("profile")
    documents = profile.get("documents", {}) if isinstance(profile, dict) else {}
    requested_file_id = _clean(document_id)

    matched_document: Optional[Dict[str, Any]] = None
    if isinstance(documents, dict) and requested_file_id:
        for document in documents.values():
            if not isinstance(document, dict):
                continue
            if _extract_document_file_id(document) == requested_file_id:
                matched_document = document
                break

    file_object_id = _parse_object_id(requested_file_id, "document_id")
    try:
        grid_out = await profile_documents_bucket.open_download_stream(file_object_id)
    except Exception:
        raise HTTPException(status_code=404, detail="Document not found")

    metadata = grid_out.metadata if isinstance(grid_out.metadata, dict) else {}
    has_profile_reference = bool(matched_document)
    has_metadata_access = _agency_metadata_matches(
        metadata,
        driver_user_id,
        normalized_driver_email,
    )
    if not has_profile_reference and not has_metadata_access:
        try:
            await grid_out.close()
        except Exception as exc:
            logger.debug("Failed to close unauthorized agency document stream: %s", exc)
        raise HTTPException(status_code=404, detail="Document not found")

    filename = (
        _clean_optional_text(grid_out.filename)
        or _clean_optional_text(matched_document.get("name") if isinstance(matched_document, dict) else None)
        or f"document-{requested_file_id}"
    )
    content_type = (
        _normalize_content_type(matched_document.get("contentType") if isinstance(matched_document, dict) else None)
        or _normalize_content_type(metadata.get("contentType"))
        or "application/octet-stream"
    )
    headers = {
        "Content-Disposition": f'inline; filename="{filename}"',
        "Cache-Control": "private, max-age=300",
    }

    return StreamingResponse(
        _gridfs_stream_reader(grid_out),
        media_type=content_type,
        headers=headers,
    )


@app.get("/api/agency/company-logo")
@app.get("/api/driver/company-logo")
async def stream_agency_company_logo(
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))
    try:
        context = await _resolve_agency_profile_context(
            driver_user_id,
            payload.get("email"),
            include_profile=True,
            include_documents=True,
            include_document_data=True,
        )
        normalized_driver_email = context.get("email")
        profile = context.get("profile")
        documents = profile.get("documents", {}) if isinstance(profile, dict) else {}
        company_logo = documents.get("companyLogo") if isinstance(documents, dict) else None

        def _response_from_data_url(
            raw_data_url: Optional[str],
            logo_document: Optional[Dict[str, Any]] = None,
        ) -> Optional[Response]:
            cleaned_data_url = _clean_optional_text(raw_data_url)
            if not cleaned_data_url or not cleaned_data_url.startswith("data:"):
                return None

            parsed_payload = _parse_data_url(cleaned_data_url)
            content_type = _validate_document_content_type(
                "companyLogo",
                parsed_payload.get("contentType")
                or ((logo_document or {}).get("contentType") if isinstance(logo_document, dict) else None),
            )
            filename = (
                _clean_optional_text((logo_document or {}).get("name"))
                or "company-logo"
            )
            headers = {
                "Content-Disposition": f'inline; filename="{filename}"',
                "Cache-Control": "private, max-age=300",
            }
            return Response(
                content=parsed_payload["bytes"],
                media_type=content_type,
                headers=headers,
            )

        async def _stream_file(
            file_id: str,
            logo_document: Optional[Dict[str, Any]] = None,
            allow_profile_reference: bool = False,
        ):
            file_object_id = _parse_object_id(file_id, "document_id")
            try:
                grid_out = await profile_documents_bucket.open_download_stream(file_object_id)
            except Exception as exc:
                logger.debug("Unable to open agency logo stream for file %s: %s", file_id, exc)
                return None

            metadata = grid_out.metadata if isinstance(grid_out.metadata, dict) else {}
            has_metadata_access = _agency_metadata_matches(metadata, driver_user_id, normalized_driver_email)
            has_profile_reference = (
                allow_profile_reference
                and isinstance(logo_document, dict)
                and _extract_document_file_id(logo_document) == file_id
            )
            if not has_metadata_access and not has_profile_reference:
                try:
                    await grid_out.close()
                except Exception as exc:
                    logger.debug("Failed to close unauthorized agency logo stream: %s", exc)
                return None

            filename = (
                _clean_optional_text(grid_out.filename)
                or _clean_optional_text((logo_document or {}).get("name"))
                or "company-logo"
            )
            content_type = (
                _normalize_content_type((logo_document or {}).get("contentType"))
                or _normalize_content_type(metadata.get("contentType"))
                or "application/octet-stream"
            )
            headers = {
                "Content-Disposition": f'inline; filename="{filename}"',
                "Cache-Control": "private, max-age=300",
            }
            return StreamingResponse(
                _gridfs_stream_reader(grid_out),
                media_type=content_type,
                headers=headers,
            )

        if isinstance(company_logo, dict):
            preview_response = _response_from_data_url(
                company_logo.get("previewDataUrl"),
                company_logo,
            )
            if preview_response is not None:
                return preview_response

            inline_response = _response_from_data_url(
                company_logo.get("dataUrl"),
                company_logo,
            )
            if inline_response is not None and not _extract_document_file_id(company_logo):
                return inline_response

            file_id = _extract_document_file_id(company_logo)
            if file_id:
                streamed = await _stream_file(
                    file_id,
                    company_logo,
                    allow_profile_reference=True,
                )
                if streamed is not None:
                    return streamed

        latest_file_id = await _find_latest_agency_document_file_id(
            "companyLogo",
            driver_user_id,
            normalized_driver_email,
        )
        if latest_file_id:
            streamed = await _stream_file(latest_file_id, company_logo if isinstance(company_logo, dict) else None)
            if streamed is not None:
                return streamed

        fallback_inline_response = _response_from_data_url(
            company_logo.get("dataUrl") if isinstance(company_logo, dict) else None,
            company_logo if isinstance(company_logo, dict) else None,
        )
        if fallback_inline_response is not None:
            return fallback_inline_response

        return Response(status_code=204)
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Failed to stream agency company logo for user %s: %s", driver_user_id, exc)
        return Response(status_code=204)


@app.get("/api/agency/profile")
@app.get("/api/driver/profile")
async def get_agency_profile(
    includeDocuments: bool = Query(default=True),
    includeDocumentData: bool = Query(default=False),
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))
    context = await _resolve_agency_profile_context(
        driver_user_id,
        payload.get("email"),
        include_profile=True,
        include_documents=includeDocuments,
        include_document_data=includeDocumentData,
    )
    profile = context.get("profile")
    verification_status = context.get("status", "not_submitted")

    serialized_profile = _serialize_agency_profile(
        profile,
        include_documents=includeDocuments,
        include_document_data=includeDocumentData,
    ) if profile else None
    if serialized_profile:
        serialized_profile["verificationStatus"] = verification_status

    return {
        "profile": serialized_profile,
        "verificationStatus": verification_status,
        "canAddVehicle": verification_status == "approved",
    }


@app.post("/api/agency/profile")
@app.post("/api/driver/profile")
async def update_agency_profile(
    profile_input: AgencyProfileSubmissionModel,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))

    if not profile_input.termsAccepted:
        raise HTTPException(status_code=400, detail="You must accept terms and conditions")

    form_data = {
        key: (_clean(value) if isinstance(value, str) else value)
        for key, value in _to_dict(profile_input.formData).items()
    }
    _validate_agency_profile_form(form_data)

    document_payload = _to_dict(profile_input).get("documents", {}) or {}

    driver_user = await _get_user_by_id(driver_user_id)
    if not driver_user:
        raise HTTPException(status_code=404, detail="Agency account not found")

    driver_email = _clean(
        str(payload.get("email") or driver_user.get("email") or "").lower()
    )
    existing_profile = await agency_profiles_collection.find_one(
        {"driverUserId": driver_user_id},
        sort=[("updatedAt", -1), ("submittedAt", -1), ("createdAt", -1)],
    )
    target_profile = existing_profile

    legacy_profile = None
    if not target_profile and driver_email:
        legacy_query: Dict[str, Any] = {
            "driverEmail": driver_email,
            "$or": [{"driverUserId": None}, {"driverUserId": ""}],
        }
        legacy_profile = await agency_profiles_collection.find_one(
            legacy_query,
            sort=[("updatedAt", -1), ("submittedAt", -1), ("createdAt", -1)],
        )
        target_profile = legacy_profile

    existing_documents = (
        target_profile.get("documents", {})
        if isinstance(target_profile.get("documents"), dict)
        else {}
    ) if target_profile else {}
    now = datetime.utcnow()
    sanitized_documents: Dict[str, Optional[Dict[str, Any]]] = {}
    for key, value in document_payload.items():
        if key not in AGENCY_PROFILE_DOCUMENT_KEYS:
            continue
        if not value:
            sanitized_documents[key] = None
            continue

        sanitized_input = _sanitize_document_input(value)
        existing_document = existing_documents.get(key)
        existing_file_id = _extract_document_file_id(existing_document)
        incoming_file_id = _extract_document_file_id(sanitized_input)
        incoming_data_url = _clean(sanitized_input.get("dataUrl"))

        if incoming_file_id and existing_file_id and incoming_file_id == existing_file_id:
            sanitized_documents[key] = existing_document
            continue

        if incoming_data_url and incoming_data_url.startswith("data:"):
            stored_document = await _store_document_in_gridfs(
                key,
                sanitized_input,
                profile_kind="agency",
                user_id=driver_user_id,
                user_email=driver_email,
            )
            preview_payload = _build_inline_image_preview_payload(key, sanitized_input)
            if preview_payload:
                stored_document["previewDataUrl"] = preview_payload["dataUrl"]
            sanitized_documents[key] = stored_document
            continue

        sanitized_documents[key] = None

    merged_documents: Dict[str, Optional[Dict[str, Any]]] = dict(existing_documents)
    for key, value in sanitized_documents.items():
        if value:
            previous_document = merged_documents.get(key)
            previous_file_id = _extract_document_file_id(previous_document)
            merged_documents[key] = value
            new_file_id = _extract_document_file_id(value)
            if previous_file_id and new_file_id and previous_file_id != new_file_id:
                await _delete_gridfs_file(previous_file_id)

    _validate_agency_documents(merged_documents)

    profile_update = {
        "driverId": driver_user_id,
        "driverUserId": driver_user_id,
        "driverEmail": driver_email,
        "driverName": driver_user.get("name") or form_data.get("fullName"),
        "formData": form_data,
        "documents": merged_documents,
        "verificationStatus": "pending",
        "reviewNote": None,
        "reviewedBy": None,
        "reviewedAt": None,
        "submittedAt": now,
        "updatedAt": now,
    }

    if existing_profile:
        await agency_profiles_collection.update_one(
            {"_id": existing_profile["_id"]},
            {"$set": profile_update},
        )
        target_profile_id = existing_profile["_id"]
    else:
        if legacy_profile:
            await agency_profiles_collection.update_one(
                {"_id": legacy_profile["_id"]},
                {"$set": profile_update},
            )
            target_profile_id = legacy_profile["_id"]
        else:
            insert_payload = {**profile_update, "createdAt": now}
            insert_result = await agency_profiles_collection.insert_one(insert_payload)
            target_profile_id = insert_result.inserted_id

    if driver_email:
        await agency_profiles_collection.delete_many(
            {
                "driverEmail": driver_email,
                "_id": {"$ne": target_profile_id},
                "$or": [{"driverUserId": None}, {"driverUserId": ""}],
            }
        )

    await _set_agency_profile_status(driver_user_id, "pending")

    context = await _resolve_agency_profile_context(
        driver_user_id,
        driver_email,
        include_profile=True,
        include_documents=True,
        include_document_data=False,
    )
    updated_profile = context.get("profile")

    return {
        "message": "Profile submitted successfully and sent for admin approval",
        "verificationStatus": context.get("status", "pending"),
        "canAddVehicle": context.get("status") == "approved",
        "profile": (
            _serialize_agency_profile(
                updated_profile,
                include_documents=True,
                include_document_data=False,
            )
            if updated_profile
            else None
        ),
    }


# ======================================
# CUSTOMER PROFILE APIs
# ======================================

@app.get("/api/customer/profile-status")
async def get_customer_profile_status(authorization: Optional[str] = Header(default=None)):
    payload = _require_customer_payload(authorization)
    customer_user_id = str(payload.get("sub"))
    context = await _resolve_customer_profile_context(
        customer_user_id,
        payload.get("email"),
        include_profile=True,
        include_documents=False,
        include_document_data=False,
    )
    profile = context.get("profile")
    verification_status = context.get("status", "not_submitted")
    status_message_map = {
        "approved": "Profile verified. You can book transport now.",
        "pending": "Profile submitted. Waiting for admin approval.",
        "rejected": "Profile rejected. Please update details and resubmit.",
        "not_submitted": "Complete your profile details to continue",
    }

    return {
        "profileSubmitted": verification_status != "not_submitted",
        "verificationStatus": verification_status,
        "canBook": verification_status == "approved",
        "message": status_message_map.get(verification_status, "Profile status available"),
        "reviewNote": profile.get("reviewNote") if profile else None,
        "submittedAt": _to_iso(profile.get("submittedAt")) if profile else None,
        "reviewedAt": _to_iso(profile.get("reviewedAt")) if profile else None,
    }


@app.get("/api/customer/profile-photo")
async def stream_customer_profile_photo(
    token: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
):
    if authorization:
        payload = _require_customer_payload(authorization)
    elif token:
        payload = _decode_access_token(token)
        if payload.get("scope") != CUSTOMER_PROFILE_PHOTO_TOKEN_SCOPE or not payload.get("sub"):
            raise HTTPException(status_code=401, detail="Invalid customer profile photo token")
    else:
        raise HTTPException(status_code=401, detail="Authorization header is required")

    customer_user_id = str(payload.get("sub"))
    try:
        def _profile_photo_headers(filename: str) -> Dict[str, str]:
            return {
                "Content-Disposition": f'inline; filename="{filename}"',
                "Cache-Control": "private, no-store, max-age=0, must-revalidate",
                "Pragma": "no-cache",
                "Expires": "0",
                "Vary": "Authorization",
            }

        context = await _resolve_customer_profile_context(
            customer_user_id,
            payload.get("email"),
            include_profile=True,
            include_documents=True,
            include_document_data=True,
        )
        normalized_customer_email = context.get("email")
        profile = context.get("profile")
        documents = profile.get("documents", {}) if isinstance(profile, dict) else {}
        profile_photo = documents.get("profilePhoto") if isinstance(documents, dict) else None

        def _response_from_data_url(
            raw_data_url: Optional[str],
            photo_document: Optional[Dict[str, Any]] = None,
        ) -> Optional[Response]:
            cleaned_data_url = _clean_optional_text(raw_data_url)
            if not cleaned_data_url or not cleaned_data_url.startswith("data:"):
                return None

            parsed_payload = _parse_data_url(cleaned_data_url)
            content_type = _validate_document_content_type(
                "profilePhoto",
                parsed_payload.get("contentType")
                or ((photo_document or {}).get("contentType") if isinstance(photo_document, dict) else None),
            )
            filename = (
                _clean_optional_text((photo_document or {}).get("name"))
                or "profile-photo"
            )
            return Response(
                content=parsed_payload["bytes"],
                media_type=content_type,
                headers=_profile_photo_headers(filename),
            )

        async def _stream_file(
            file_id: str,
            photo_document: Optional[Dict[str, Any]] = None,
            allow_profile_reference: bool = False,
        ):
            file_object_id = _parse_object_id(file_id, "document_id")
            try:
                grid_out = await profile_documents_bucket.open_download_stream(file_object_id)
            except Exception as exc:
                logger.debug("Unable to open customer profile photo stream for file %s: %s", file_id, exc)
                return None

            metadata = grid_out.metadata if isinstance(grid_out.metadata, dict) else {}
            has_metadata_access = _customer_metadata_matches(
                metadata,
                customer_user_id,
                normalized_customer_email,
            )
            has_profile_reference = (
                allow_profile_reference
                and isinstance(photo_document, dict)
                and _extract_document_file_id(photo_document) == file_id
            )
            if not has_metadata_access and not has_profile_reference:
                try:
                    await grid_out.close()
                except Exception as exc:
                    logger.debug("Failed to close unauthorized customer photo stream: %s", exc)
                return None

            filename = (
                _clean_optional_text(grid_out.filename)
                or _clean_optional_text((photo_document or {}).get("name"))
                or "profile-photo"
            )
            content_type = (
                _normalize_content_type((photo_document or {}).get("contentType"))
                or _normalize_content_type(metadata.get("contentType"))
                or "application/octet-stream"
            )
            return StreamingResponse(
                _gridfs_stream_reader(grid_out),
                media_type=content_type,
                headers=_profile_photo_headers(filename),
            )

        if isinstance(profile_photo, dict):
            preview_response = _response_from_data_url(
                profile_photo.get("previewDataUrl"),
                profile_photo,
            )
            if preview_response is not None:
                return preview_response

            inline_response = _response_from_data_url(
                profile_photo.get("dataUrl"),
                profile_photo,
            )
            if inline_response is not None and not _extract_document_file_id(profile_photo):
                return inline_response

            file_id = _extract_document_file_id(profile_photo)
            if file_id:
                streamed = await _stream_file(
                    file_id,
                    profile_photo,
                    allow_profile_reference=True,
                )
                if streamed is not None:
                    return streamed

        latest_file_id = await _find_latest_customer_document_file_id(
            "profilePhoto",
            customer_user_id,
            normalized_customer_email,
        )
        if latest_file_id:
            streamed = await _stream_file(latest_file_id, profile_photo if isinstance(profile_photo, dict) else None)
            if streamed is not None:
                return streamed

        fallback_inline_response = _response_from_data_url(
            profile_photo.get("dataUrl") if isinstance(profile_photo, dict) else None,
            profile_photo if isinstance(profile_photo, dict) else None,
        )
        if fallback_inline_response is not None:
            return fallback_inline_response

        return Response(status_code=204)
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Failed to stream customer profile photo for user %s: %s", customer_user_id, exc)
        return Response(status_code=204)


@app.get("/api/customer/profile")
async def get_customer_profile(
    request: Request,
    includeDocuments: bool = Query(default=True),
    includeDocumentData: bool = Query(default=False),
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_customer_payload(authorization)
    customer_user_id = str(payload.get("sub"))
    context = await _resolve_customer_profile_context(
        customer_user_id,
        payload.get("email"),
        include_profile=True,
        include_documents=includeDocuments,
        include_document_data=includeDocumentData,
    )
    profile = context.get("profile")
    verification_status = context.get("status", "not_submitted")
    normalized_customer_email = context.get("email")

    if profile and includeDocuments and includeDocumentData:
        await _hydrate_customer_profile_photo_for_response(
            profile,
            customer_user_id,
            normalized_customer_email,
            request,
        )

    serialized_profile = (
        _serialize_customer_profile(
            profile,
            include_documents=includeDocuments,
            include_document_data=includeDocumentData,
        )
        if profile
        else None
    )
    if serialized_profile:
        serialized_profile["verificationStatus"] = verification_status

    return {
        "profile": serialized_profile,
        "verificationStatus": verification_status,
        "canBook": verification_status == "approved",
    }


@app.post("/api/customer/profile")
async def submit_customer_profile(
    profile_input: CustomerProfileSubmissionModel,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_customer_payload(authorization)
    customer_user_id = str(payload.get("sub"))

    form_data = {
        key: (_clean(value) if isinstance(value, str) else value)
        for key, value in _to_dict(profile_input.formData).items()
    }
    user_type = _validate_customer_profile_form(form_data)

    document_payload = _to_dict(profile_input).get("documents", {}) or {}

    customer_user = await _get_user_by_id(customer_user_id)
    if not customer_user:
        raise HTTPException(status_code=404, detail="Customer account not found")

    customer_email = _clean(
        str(payload.get("email") or customer_user.get("email") or "").lower()
    )

    existing_profile = await customer_profiles_collection.find_one(
        {"customerUserId": customer_user_id},
        sort=[("updatedAt", -1), ("submittedAt", -1), ("createdAt", -1)],
    )
    target_profile = existing_profile

    legacy_profile = None
    if not target_profile and customer_email:
        legacy_query: Dict[str, Any] = {
            "customerEmail": customer_email,
            "$or": [{"customerUserId": None}, {"customerUserId": ""}],
        }
        legacy_profile = await customer_profiles_collection.find_one(
            legacy_query,
            sort=[("updatedAt", -1), ("submittedAt", -1), ("createdAt", -1)],
        )
        target_profile = legacy_profile

    existing_documents = (
        target_profile.get("documents", {})
        if isinstance(target_profile.get("documents"), dict)
        else {}
    ) if target_profile else {}
    now = datetime.utcnow()
    sanitized_documents: Dict[str, Optional[Dict[str, Any]]] = {}
    for key, value in document_payload.items():
        if key not in CUSTOMER_PROFILE_DOCUMENT_KEYS:
            continue
        if not value:
            sanitized_documents[key] = None
            continue

        sanitized_input = _sanitize_document_input(value)
        existing_document = existing_documents.get(key)
        existing_file_id = _extract_document_file_id(existing_document)
        incoming_file_id = _extract_document_file_id(sanitized_input)
        incoming_data_url = _clean(sanitized_input.get("dataUrl"))

        if incoming_file_id and existing_file_id and incoming_file_id == existing_file_id:
            sanitized_documents[key] = existing_document
            continue

        if incoming_data_url and incoming_data_url.startswith("data:"):
            stored_document = await _store_document_in_gridfs(
                key,
                sanitized_input,
                profile_kind="customer",
                user_id=customer_user_id,
                user_email=customer_email,
            )
            sanitized_documents[key] = stored_document
            continue

        sanitized_documents[key] = None

    merged_documents: Dict[str, Optional[Dict[str, Any]]] = dict(existing_documents)
    for key, value in sanitized_documents.items():
        if value:
            previous_document = merged_documents.get(key)
            previous_file_id = _extract_document_file_id(previous_document)
            merged_documents[key] = value
            new_file_id = _extract_document_file_id(value)
            if previous_file_id and new_file_id and previous_file_id != new_file_id:
                await _delete_gridfs_file(previous_file_id)

    _validate_customer_documents(user_type, merged_documents)

    profile_update = {
        "customerId": customer_user_id,
        "customerUserId": customer_user_id,
        "customerEmail": customer_email,
        "customerName": customer_user.get("name") or form_data.get("fullName"),
        "formData": form_data,
        "documents": merged_documents,
        "verificationStatus": "pending",
        "reviewNote": None,
        "reviewedBy": None,
        "reviewedAt": None,
        "submittedAt": now,
        "updatedAt": now,
    }

    if existing_profile:
        await customer_profiles_collection.update_one(
            {"_id": existing_profile["_id"]},
            {"$set": profile_update},
        )
        target_profile_id = existing_profile["_id"]
    else:
        if legacy_profile:
            await customer_profiles_collection.update_one(
                {"_id": legacy_profile["_id"]},
                {"$set": profile_update},
            )
            target_profile_id = legacy_profile["_id"]
        else:
            insert_payload = {**profile_update, "createdAt": now}
            insert_result = await customer_profiles_collection.insert_one(insert_payload)
            target_profile_id = insert_result.inserted_id

    if customer_email:
        await customer_profiles_collection.delete_many(
            {
                "customerEmail": customer_email,
                "_id": {"$ne": target_profile_id},
                "$or": [{"customerUserId": None}, {"customerUserId": ""}],
            }
        )

    await _set_customer_profile_status(customer_user_id, "pending")

    context = await _resolve_customer_profile_context(
        customer_user_id,
        customer_email,
        include_profile=True,
        include_documents=True,
        include_document_data=False,
    )
    updated_profile = context.get("profile")

    return {
        "message": "Profile submitted successfully and sent for admin approval",
        "verificationStatus": context.get("status", "pending"),
        "canBook": context.get("status") == "approved",
        "profile": (
            _serialize_customer_profile(
                updated_profile,
                include_documents=True,
                include_document_data=False,
            )
            if updated_profile
            else None
        ),
    }


# ======================================
# AGENCY VEHICLE APIs
# ======================================

@app.get("/api/agency/vehicles")
@app.get("/api/driver/vehicles")
async def list_agency_vehicles(
    limit: int = Query(default=200, ge=1, le=1000),
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))

    cursor = vehicles_collection.find({"driverUserId": driver_user_id}).sort("createdAt", -1).limit(limit)
    vehicles = await cursor.to_list(length=limit)
    vehicles = await _reconcile_vehicle_capacity_status(vehicles)

    return {"vehicles": [_serialize_vehicle(vehicle) for vehicle in vehicles]}


@app.post("/api/agency/vehicles")
@app.post("/api/driver/vehicles")
async def create_agency_vehicle(
    vehicle: DriverVehicleModel,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))
    await _ensure_agency_is_verified(driver_user_id, payload.get("email"))

    existing_count = await vehicles_collection.count_documents({"driverUserId": driver_user_id})
    if existing_count >= 999:
        raise HTTPException(
            status_code=400,
            detail="Maximum limit of 999 transport schedules reached",
        )

    normalized_vehicle = _normalize_vehicle_payload(_to_dict(vehicle))
    now = datetime.utcnow()
    vehicle_document = {
        **normalized_vehicle,
        "driverUserId": driver_user_id,
        "driverEmail": payload.get("email"),
        "createdAt": now,
        "updatedAt": now,
    }

    insert_result = await vehicles_collection.insert_one(vehicle_document)
    created_vehicle = await vehicles_collection.find_one({"_id": insert_result.inserted_id})

    return {
        "message": "Transport added successfully",
        "vehicle": _serialize_vehicle(created_vehicle),
    }


@app.put("/api/agency/vehicles/{vehicle_id}")
@app.put("/api/driver/vehicles/{vehicle_id}")
async def update_agency_vehicle(
    vehicle_id: str,
    vehicle: DriverVehicleModel,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))
    await _ensure_agency_is_verified(driver_user_id, payload.get("email"))

    vehicle_object_id = _parse_object_id(vehicle_id, "vehicle_id")
    existing_vehicle = await vehicles_collection.find_one(
        {"_id": vehicle_object_id, "driverUserId": driver_user_id}
    )
    if not existing_vehicle:
        raise HTTPException(status_code=404, detail="Transport not found")

    normalized_vehicle = _normalize_vehicle_payload(_to_dict(vehicle))
    await vehicles_collection.update_one(
        {"_id": vehicle_object_id},
        {"$set": {**normalized_vehicle, "updatedAt": datetime.utcnow()}},
    )

    updated_vehicle = await vehicles_collection.find_one({"_id": vehicle_object_id})

    return {
        "message": "Transport updated successfully",
        "vehicle": _serialize_vehicle(updated_vehicle),
    }


@app.patch("/api/agency/vehicles/{vehicle_id}/status")
@app.patch("/api/driver/vehicles/{vehicle_id}/status")
async def update_agency_vehicle_status(
    vehicle_id: str,
    status_update: DriverVehicleStatusUpdateModel,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))

    vehicle_object_id = _parse_object_id(vehicle_id, "vehicle_id")
    existing_vehicle = await vehicles_collection.find_one(
        {"_id": vehicle_object_id, "driverUserId": driver_user_id}
    )
    if not existing_vehicle:
        raise HTTPException(status_code=404, detail="Transport not found")

    await vehicles_collection.update_one(
        {"_id": vehicle_object_id},
        {"$set": {"status": status_update.status, "updatedAt": datetime.utcnow()}},
    )

    updated_vehicle = await vehicles_collection.find_one({"_id": vehicle_object_id})

    return {
        "message": "Transport status updated successfully",
        "vehicle": _serialize_vehicle(updated_vehicle),
    }


@app.delete("/api/agency/vehicles/{vehicle_id}")
@app.delete("/api/driver/vehicles/{vehicle_id}")
async def delete_agency_vehicle(
    vehicle_id: str,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))

    vehicle_object_id = _parse_object_id(vehicle_id, "vehicle_id")
    existing_vehicle = await vehicles_collection.find_one(
        {"_id": vehicle_object_id, "driverUserId": driver_user_id}
    )
    if not existing_vehicle:
        raise HTTPException(status_code=404, detail="Transport not found")

    vehicle_id_str = str(vehicle_object_id)
    delete_vehicle_result = await vehicles_collection.delete_one({"_id": vehicle_object_id})

    bookings_delete_result = await bookings_collection.delete_many(
        {
            "driverUserId": driver_user_id,
            "vehicleId": vehicle_id_str,
        }
    )

    trips_delete_result = await trips_collection.delete_many(
        {
            "driverUserId": driver_user_id,
            "$or": [
                {"vehicleId": vehicle_id_str},
                {"vehicleId": vehicle_object_id},
            ],
        }
    )

    if delete_vehicle_result.deleted_count == 0:
        raise HTTPException(status_code=500, detail="Unable to delete transport")

    return {
        "message": "Transport deleted successfully",
        "deletedVehicleId": vehicle_id_str,
        "deletedBookingsCount": bookings_delete_result.deleted_count,
        "deletedTripsCount": trips_delete_result.deleted_count,
    }


# ======================================
# CUSTOMER TRANSPORT & BOOKING APIs
# ======================================

@app.get("/api/customer/transports")
async def search_customer_transports(
    fromCity: str = Query(default=""),
    toCity: str = Query(default=""),
    date: str = Query(default=""),
    minWeight: int = Query(default=0, ge=0),
    pickupFullAddress: str = Query(default=""),
    pickupDate: str = Query(default=""),
    pickupCity: str = Query(default=""),
    pickupState: str = Query(default=""),
    pickupLat: str = Query(default=""),
    pickupLng: str = Query(default=""),
    cargoWeight: int = Query(default=0, ge=0),
    limit: int = Query(default=200, ge=1, le=1000),
    authorization: Optional[str] = Header(default=None),
):
    _require_customer_payload(authorization)

    requested_pickup_address = _clean(pickupFullAddress) or _clean(fromCity)
    requested_pickup_city = _clean(pickupCity)
    requested_pickup_state = _clean(pickupState)
    requested_pickup_date = _clean(pickupDate) or _clean(date)
    requested_weight = cargoWeight if cargoWeight > 0 else minWeight

    if not requested_pickup_city:
        requested_pickup_city = _extract_city_from_address(requested_pickup_address)
    if not requested_pickup_state:
        requested_pickup_state = _extract_state_from_address(requested_pickup_address)

    pickup_match_context = _build_pickup_match_context(
        pickup_city=requested_pickup_city,
        pickup_state=requested_pickup_state,
        pickup_lat=pickupLat,
        pickup_lng=pickupLng,
    )
    has_pickup_match_filters = bool(
        pickup_match_context.get("pickupCity")
        or pickup_match_context.get("pickupState")
        or (
            pickup_match_context.get("pickupLat") is not None
            and pickup_match_context.get("pickupLng") is not None
        )
    )

    query: Dict[str, Any] = {"status": {"$ne": "cancelled"}}

    legacy_route_filter_mode = not _clean(pickupFullAddress) and any([_clean(fromCity), _clean(toCity), _clean(date)])
    if legacy_route_filter_mode:
        if fromCity:
            query["source"] = {"$regex": fromCity, "$options": "i"}
        if toCity:
            query["destination"] = {"$regex": toCity, "$options": "i"}
        if date:
            query["date"] = date

    cursor = vehicles_collection.find(query).sort("createdAt", -1).limit(limit)
    vehicles = await cursor.to_list(length=limit)
    vehicles = await _reconcile_vehicle_capacity_status(vehicles)
    vehicles = [
        vehicle
        for vehicle in vehicles
        if _vehicle_has_bookable_capacity(vehicle, requested_weight)
    ]

    driver_ids = {str(vehicle.get("driverUserId")) for vehicle in vehicles if vehicle.get("driverUserId")}
    driver_experience_map: Dict[str, int] = {}
    approved_driver_ids: Set[str] = set()
    if driver_ids:
        profile_cursor = agency_profiles_collection.find(
            {"driverUserId": {"$in": list(driver_ids)}, "verificationStatus": "approved"},
            {"driverUserId": 1, "formData.experience": 1},
        )
        profiles = await profile_cursor.to_list(length=len(driver_ids))
        for profile in profiles:
            driver_user_id = str(profile.get("driverUserId"))
            approved_driver_ids.add(driver_user_id)
            experience_value = profile.get("formData", {}).get("experience", 0)
            try:
                driver_experience_map[driver_user_id] = int(experience_value or 0)
            except (TypeError, ValueError):
                driver_experience_map[driver_user_id] = 0

    filtered_vehicles = [
        vehicle
        for vehicle in vehicles
        if str(vehicle.get("driverUserId")) in approved_driver_ids
    ]

    transport_match_map: Dict[str, Dict[str, Any]] = {}
    if not legacy_route_filter_mode:
        matched_vehicles: List[Dict[str, Any]] = []
        for vehicle in filtered_vehicles:
            if not _vehicle_is_available_for_pickup_date(vehicle, requested_pickup_date):
                continue
            pickup_match = {
                "matched": True,
                "matchType": "",
                "type": "",
                "distanceKm": None,
            }
            if has_pickup_match_filters:
                pickup_match = matchTruckForPickup(vehicle, pickup_match_context)
                if not pickup_match.get("matched"):
                    legacy_pickup_match = _vehicle_supports_pickup_location(
                        vehicle,
                        requested_pickup_address,
                        requested_pickup_city,
                    )
                    if not legacy_pickup_match:
                        continue
                    pickup_match = {
                        "matched": True,
                        "matchType": "CITY",
                        "type": "CITY",
                        "distanceKm": None,
                    }
            vehicle_id = str(vehicle.get("_id"))
            transport_match_map[vehicle_id] = pickup_match
            matched_vehicles.append(vehicle)
        filtered_vehicles = matched_vehicles

    serialized = [
        _serialize_transport_for_customer(
            vehicle,
            driver_experience_map.get(str(vehicle.get("driverUserId"))),
            transport_match_map.get(str(vehicle.get("_id"))),
        )
        for vehicle in filtered_vehicles
    ]
    return {"count": len(serialized), "vehicles": serialized}


@app.get("/api/customer/bookings")
async def list_customer_bookings(
    limit: int = Query(default=200, ge=1, le=1000),
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_customer_payload(authorization)
    customer_user_id = str(payload.get("sub"))

    cursor = bookings_collection.find({"customerUserId": customer_user_id}).sort("createdAt", -1).limit(limit)
    bookings = await cursor.to_list(length=limit)
    return {"count": len(bookings), "bookings": [_serialize_booking_for_customer(booking) for booking in bookings]}


@app.delete("/api/customer/bookings/{booking_id}")
async def delete_customer_booking(
    booking_id: str,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_customer_payload(authorization)
    customer_user_id = str(payload.get("sub"))

    booking_object_id = _parse_object_id(booking_id, "booking_id")
    existing_booking = await bookings_collection.find_one(
        {"_id": booking_object_id, "customerUserId": customer_user_id}
    )
    if not existing_booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    delete_result = await bookings_collection.delete_one(
        {"_id": booking_object_id, "customerUserId": customer_user_id}
    )
    if delete_result.deleted_count == 0:
        raise HTTPException(status_code=409, detail="Booking already removed")

    booking_status = _clean(str(existing_booking.get("status") or "").lower()) or ""
    try:
        cargo_weight = int(existing_booking.get("cargoWeight") or 0)
    except (TypeError, ValueError):
        cargo_weight = 0
    cargo_weight = max(cargo_weight, 0)

    vehicle_id = _clean(str(existing_booking.get("vehicleId") or ""))
    vehicle_object_id = _safe_object_id(vehicle_id) if vehicle_id else None

    restored_capacity_kg = 0
    vehicle_available_space: Optional[int] = None
    should_restore_capacity = cargo_weight > 0 and booking_status not in {"delivered", "completed"}
    if should_restore_capacity and vehicle_object_id:
        now = datetime.utcnow()
        updated_vehicle = await vehicles_collection.find_one_and_update(
            {"_id": vehicle_object_id},
            [
                {
                    "$set": {
                        "availableSpace": {
                            "$min": [
                                {"$add": [{"$ifNull": ["$availableSpace", 0]}, cargo_weight]},
                                {
                                    "$ifNull": [
                                        "$loadCapacity",
                                        {"$add": [{"$ifNull": ["$availableSpace", 0]}, cargo_weight]},
                                    ]
                                },
                            ]
                        },
                    }
                },
                {
                    "$set": {
                        "status": {
                            "$cond": [
                                {"$lte": ["$availableSpace", 0]},
                                "unavailable",
                                "active",
                            ]
                        },
                        "updatedAt": now,
                    }
                }
            ],
            return_document=ReturnDocument.AFTER,
        )
        if updated_vehicle:
            restored_capacity_kg = cargo_weight
            try:
                vehicle_available_space = int(updated_vehicle.get("availableSpace", 0))
            except (TypeError, ValueError):
                vehicle_available_space = None

    return {
        "message": "Booking deleted successfully",
        "deletedBookingId": str(booking_object_id),
        "vehicleId": vehicle_id,
        "restoredCapacityKg": restored_capacity_kg,
        "vehicleAvailableSpace": vehicle_available_space,
    }


@app.get("/api/customer/bookings/{booking_id}/support-context")
async def get_customer_booking_support_context(
    booking_id: str,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_customer_payload(authorization)
    customer_user_id = str(payload.get("sub"))
    booking = await _get_completed_booking_for_support(booking_id, "customer", customer_user_id)
    return await _build_booking_support_context(booking, "customer")


@app.post("/api/customer/bookings/{booking_id}/support")
async def create_customer_booking_support_request(
    booking_id: str,
    support_request: BookingSupportCreateModel,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_customer_payload(authorization)
    customer_user_id = str(payload.get("sub"))
    booking = await _get_completed_booking_for_support(booking_id, "customer", customer_user_id)
    context = await _build_booking_support_context(booking, "customer")
    message = _clean(support_request.message)
    if not message:
        raise HTTPException(status_code=400, detail="Message is required")
    if len(message) > 2000:
        raise HTTPException(status_code=400, detail="Message must be 2000 characters or less")

    now_iso = datetime.utcnow().replace(microsecond=0).isoformat() + "Z"
    complaint_payload = {
        "type": "booking_support",
        "status": "open",
        "bookingId": str(booking.get("_id")),
        "bookingStatus": booking.get("status"),
        "booking": context.get("booking"),
        "submittedBy": context.get("submittedBy"),
        "oppositeParty": context.get("oppositeParty"),
        "message": message,
        "createdAt": now_iso,
        "updatedAt": now_iso,
        "resolvedAt": None,
        "resolvedBy": None,
    }
    insert_result = await complaints_collection.insert_one(complaint_payload)
    created_complaint = await complaints_collection.find_one({"_id": insert_result.inserted_id})
    return {
        "message": "Support request sent to admin",
        "complaint": _serialize_complaint(created_complaint or complaint_payload),
    }


@app.post("/api/customer/bookings")
async def create_customer_booking(
    booking_request: CustomerBookingRequestModel,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_customer_payload(authorization)
    customer_user_id = str(payload.get("sub"))

    await _ensure_customer_is_verified(customer_user_id, payload.get("email"))

    customer_user = await _get_user_by_id(customer_user_id)
    customer_context = await _resolve_customer_profile_context(
        customer_user_id,
        payload.get("email"),
        include_profile=True,
        include_documents=False,
        include_document_data=False,
    )
    customer_profile = customer_context.get("profile") or {}
    customer_form = customer_profile.get("formData", {}) if isinstance(customer_profile, dict) else {}

    booking_request_data = _to_dict(booking_request)

    def _pick_string(*keys: str) -> Optional[str]:
        for key in keys:
            raw_value = booking_request_data.get(key)
            if raw_value is None:
                continue
            if isinstance(raw_value, str):
                cleaned = _clean(raw_value)
                if cleaned:
                    return cleaned
            else:
                cleaned = _clean(str(raw_value))
                if cleaned:
                    return cleaned
        return None

    cargo_weight_value = booking_request_data.get("cargoWeight")
    if cargo_weight_value is None:
        cargo_weight_value = booking_request_data.get("weight")
    try:
        numeric_weight = float(cargo_weight_value)
    except (TypeError, ValueError):
        numeric_weight = 0.0
    if numeric_weight <= 0:
        raise HTTPException(status_code=400, detail="weight must be greater than 0")
    weight = int(numeric_weight)
    if numeric_weight != int(numeric_weight):
        weight += 1

    pickup_full_address = _pick_string("pickup_full_address", "pickupFullAddress")
    pickup_area = _pick_string("pickup_area", "pickupArea")
    pickup_city = _pick_string("pickup_city", "pickupCity")
    pickup_state = _pick_string("pickup_state", "pickupState")
    pickup_pincode = _pick_string("pickup_pincode", "pickupPincode")
    pickup_lat = booking_request_data.get("pickup_lat")
    if pickup_lat is None:
        pickup_lat = booking_request_data.get("pickupLat")
    pickup_lng = booking_request_data.get("pickup_lng")
    if pickup_lng is None:
        pickup_lng = booking_request_data.get("pickupLng")
    pickup_contact_name = _pick_string("pickup_contact_name", "pickupContactName")
    pickup_phone = _pick_string("pickup_phone", "pickupPhone")
    pickup_date = _pick_string("pickup_date", "pickupDate")
    pickup_time_window_from = _pick_string("pickup_time_window_from", "pickupTimeWindowFrom")
    pickup_time_window_to = _pick_string("pickup_time_window_to", "pickupTimeWindowTo")
    drop_full_address = _pick_string("drop_full_address", "dropFullAddress")
    drop_area = _pick_string("drop_area", "dropArea")
    drop_city = _pick_string("drop_city", "dropCity")
    drop_state = _pick_string("drop_state", "dropState")
    drop_pincode = _pick_string("drop_pincode", "dropPincode")
    drop_lat = booking_request_data.get("drop_lat")
    if drop_lat is None:
        drop_lat = booking_request_data.get("dropLat")
    drop_lng = booking_request_data.get("drop_lng")
    if drop_lng is None:
        drop_lng = booking_request_data.get("dropLng")
    receiver_name = _pick_string("receiver_name", "receiverName")
    receiver_phone = _pick_string("receiver_phone", "receiverPhone")
    cargo_type = _pick_string("cargoType") or "General Goods"
    fragile = _to_bool(booking_request_data.get("fragile"))
    helpers_required = _to_bool(
        booking_request_data.get("helpers_required")
        if booking_request_data.get("helpers_required") is not None
        else booking_request_data.get("helpersRequired")
    )

    vehicle_object_id = _parse_object_id(booking_request.vehicleId, "vehicleId")
    vehicle = await vehicles_collection.find_one({"_id": vehicle_object_id})
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")
    [vehicle] = await _reconcile_vehicle_capacity_status([vehicle])
    if _normalize_vehicle_status(vehicle.get("status")) == "cancelled":
        raise HTTPException(status_code=400, detail="Vehicle is unavailable")

    # Backward-compatible fallback values for older clients.
    pickup_full_address = pickup_full_address or _clean(vehicle.get("source")) or "Pickup location"
    drop_full_address = drop_full_address or _clean(vehicle.get("destination")) or "Drop location"
    pickup_date = pickup_date or _clean(vehicle.get("availableFromDate")) or _clean(vehicle.get("date"))
    pickup_contact_name = (
        pickup_contact_name
        or _clean(customer_form.get("fullName"))
        or _clean(customer_user.get("name") if customer_user else None)
    )
    pickup_phone = (
        pickup_phone
        or _clean(customer_form.get("mobile"))
        or _clean(customer_user.get("mobile") if customer_user else None)
    )
    receiver_name = receiver_name or pickup_contact_name
    receiver_phone = receiver_phone or pickup_phone
    pickup_time_window_from = pickup_time_window_from or "09:00"
    pickup_time_window_to = pickup_time_window_to or "18:00"
    pickup_area = pickup_area or _extract_area_from_address(pickup_full_address)
    drop_area = drop_area or _extract_area_from_address(drop_full_address)
    pickup_city = pickup_city or _extract_city_from_address(pickup_full_address)
    drop_city = drop_city or _extract_city_from_address(drop_full_address)
    pickup_city = pickup_city or pickup_area
    drop_city = drop_city or drop_area
    pickup_state = pickup_state or _extract_state_from_address(pickup_full_address)
    drop_state = drop_state or _extract_state_from_address(drop_full_address)
    pickup_pincode = _normalize_pincode(pickup_pincode) or _extract_pincode_from_address(pickup_full_address)
    drop_pincode = _normalize_pincode(drop_pincode) or _extract_pincode_from_address(drop_full_address)

    required_shipment_fields = {
        "pickup_full_address": pickup_full_address,
        "pickup_phone": pickup_phone,
        "pickup_date": pickup_date,
        "pickup_time_window_from": pickup_time_window_from,
        "pickup_time_window_to": pickup_time_window_to,
        "drop_full_address": drop_full_address,
        "receiver_name": receiver_name,
        "receiver_phone": receiver_phone,
    }
    for field_name, field_value in required_shipment_fields.items():
        if not _clean(str(field_value or "")):
            raise HTTPException(status_code=400, detail=f"{field_name} is required")

    normalized_pickup_date = _normalize_date_string(pickup_date, "pickup_date", required=True)

    pickup_match_context = _build_pickup_match_context(
        pickup_city=pickup_city,
        pickup_state=pickup_state,
        pickup_lat=pickup_lat,
        pickup_lng=pickup_lng,
    )
    pickup_match = {
        "matched": False,
        "matchType": None,
        "type": None,
        "distanceKm": None,
    }
    has_pickup_match_filters = bool(
        pickup_match_context.get("pickupCity")
        or pickup_match_context.get("pickupState")
        or (
            pickup_match_context.get("pickupLat") is not None
            and pickup_match_context.get("pickupLng") is not None
        )
    )
    if has_pickup_match_filters:
        pickup_match = matchTruckForPickup(vehicle, pickup_match_context)
    if not pickup_match.get("matched"):
        legacy_pickup_match = _vehicle_supports_pickup_location(
            vehicle,
            pickup_full_address,
            pickup_city,
            pickup_area,
        )
        if legacy_pickup_match:
            pickup_match = {
                "matched": True,
                "matchType": "CITY",
                "type": "CITY",
                "distanceKm": None,
            }
    now = datetime.utcnow()
    updated_vehicle = await vehicles_collection.find_one_and_update(
        {"_id": vehicle_object_id, "availableSpace": {"$gte": weight}, "status": {"$ne": "cancelled"}},
        [
            {
                "$set": {
                    "availableSpace": {
                        "$max": [
                            {"$subtract": [{"$ifNull": ["$availableSpace", 0]}, weight]},
                            0,
                        ]
                    }
                }
            },
            {
                "$set": {
                    "status": {
                        "$cond": [
                            {"$lte": ["$availableSpace", 0]},
                            "unavailable",
                            "active",
                        ]
                    },
                    "updatedAt": now,
                }
            },
        ],
        return_document=ReturnDocument.AFTER,
    )
    if not updated_vehicle:
        raise HTTPException(status_code=400, detail="Truck is already booked or full")

    price_per_kg = _to_int(vehicle.get("price"), 0)
    total_amount = weight * price_per_kg

    customer_name = (
        _clean(customer_form.get("fullName"))
        or _clean(customer_user.get("name") if customer_user else None)
        or "Customer"
    )
    customer_mobile = (
        _clean(customer_form.get("mobile"))
        or _clean(customer_user.get("mobile") if customer_user else None)
    )
    route_from = pickup_city or pickup_area or _clean(vehicle.get("source")) or "Pickup"
    route_to = drop_city or drop_area or _clean(vehicle.get("destination")) or "Drop"
    pickup_location = _normalize_google_location({"lat": pickup_lat, "lng": pickup_lng})
    drop_location = _normalize_google_location({"lat": drop_lat, "lng": drop_lng})

    booking_payload = {
        "customerUserId": customer_user_id,
        "customerEmail": _clean(str(payload.get("email") or "").lower()),
        "customerName": customer_name,
        "customerMobile": customer_mobile,
        "vehicleId": str(vehicle_object_id),
        "vehicleNumber": vehicle.get("vehicleNumber"),
        "driverUserId": vehicle.get("driverUserId"),
        "driverName": vehicle.get("driverName"),
        "route": f"{route_from} to {route_to}",
        "fromCity": route_from,
        "toCity": route_to,
        "pickup_full_address": pickup_full_address,
        "pickup_area": pickup_area,
        "pickup_city": pickup_city,
        "pickup_state": pickup_state,
        "pickup_pincode": pickup_pincode,
        "pickup_contact_name": pickup_contact_name,
        "pickup_phone": pickup_phone,
        "pickup_date": normalized_pickup_date,
        "pickup_time_window_from": pickup_time_window_from,
        "pickup_time_window_to": pickup_time_window_to,
        "drop_full_address": drop_full_address,
        "drop_area": drop_area,
        "drop_city": drop_city,
        "drop_state": drop_state,
        "drop_pincode": drop_pincode,
        "receiver_name": receiver_name,
        "receiver_phone": receiver_phone,
        "cargoWeight": weight,
        "cargoType": cargo_type,
        "fragile": fragile,
        "helpers_required": helpers_required,
        "pricePerKg": price_per_kg,
        "totalAmount": total_amount,
        "pickupMatchType": pickup_match.get("matchType") or None,
        "pickupMatchDistanceKm": pickup_match.get("distanceKm"),
        "paymentMethod": _clean(booking_request.paymentMethod) or "cash",
        "paymentStatus": "pending",
        "status": "pending",
        "bookingDate": now.replace(microsecond=0).isoformat() + "Z",
        "travelDate": normalized_pickup_date,
        "pickup_location": pickup_location,
        "drop_location": drop_location,
        "tracking": {
            "stage": TRACKING_STAGE_PENDING,
            "isOnline": False,
            "lastSeenAt": None,
            "lastLocation": None,
            "pickupLocation": pickup_location,
            "dropLocation": drop_location,
            "events": [],
            "driverLink": None,
            "driverTokenHash": None,
            "driverTokenIssuedAt": None,
            "driverTokenExpiresAt": None,
        },
        "createdAt": now.replace(microsecond=0).isoformat() + "Z",
        "updatedAt": now.replace(microsecond=0).isoformat() + "Z",
    }

    insert_result = await bookings_collection.insert_one(booking_payload)
    created_booking = await bookings_collection.find_one({"_id": insert_result.inserted_id})
    return {"message": "Booking created", "booking": _serialize_booking_for_customer(created_booking)}


# ======================================
# AGENCY REQUEST APIs
# ======================================

@app.get("/api/agency/requests")
@app.get("/api/driver/requests")
async def list_agency_requests(
    limit: int = Query(default=200, ge=1, le=1000),
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))

    cursor = bookings_collection.find(
        {"driverUserId": driver_user_id, "status": "pending"}
    ).sort("createdAt", -1).limit(limit)
    bookings = await cursor.to_list(length=limit)

    return {
        "count": len(bookings),
        "requests": [_serialize_booking_for_agency(booking) for booking in bookings],
    }


@app.get("/api/agency/bookings")
@app.get("/api/driver/bookings")
async def list_agency_bookings(
    status: str = Query(default="confirmed"),
    limit: int = Query(default=200, ge=1, le=1000),
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))

    normalized_status = _clean(status.lower() if status else None) or "confirmed"
    allowed_statuses = {"all", *BOOKING_STATUS_ALIASES.keys()}
    if normalized_status not in allowed_statuses:
        raise HTTPException(status_code=400, detail="Invalid status filter")

    query: Dict[str, Any] = {"driverUserId": driver_user_id}
    if normalized_status != "all":
        query.update(_booking_status_query(normalized_status))

    cursor = bookings_collection.find(query).sort("createdAt", -1).limit(limit)
    bookings = await cursor.to_list(length=limit)

    return {
        "count": len(bookings),
        "bookings": [_serialize_booking_for_agency(booking) for booking in bookings],
    }


@app.post("/api/agency/requests/{booking_id}/accept")
@app.post("/api/driver/requests/{booking_id}/accept")
async def accept_agency_request(
    booking_id: str,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))

    booking_object_id = _parse_object_id(booking_id, "booking_id")
    existing_booking = await bookings_collection.find_one({"_id": booking_object_id})
    if not existing_booking:
        raise HTTPException(status_code=404, detail="Request not found")

    if str(existing_booking.get("driverUserId")) != driver_user_id:
        raise HTTPException(status_code=403, detail="You are not assigned to this request")

    if existing_booking.get("status") != "pending":
        raise HTTPException(status_code=409, detail="Request already taken by another user")

    driver_user = await _get_user_by_id(driver_user_id)
    driver_context = await _resolve_agency_profile_context(
        driver_user_id,
        payload.get("email"),
        include_profile=True,
        include_documents=False,
        include_document_data=False,
    )
    driver_profile = driver_context.get("profile") or {}
    driver_form = driver_profile.get("formData", {}) if isinstance(driver_profile, dict) else {}
    company_name = _clean(driver_form.get("companyName"))
    accepted_by_name = (
        company_name
        or _clean(driver_form.get("fullName"))
        or _clean(driver_user.get("name") if driver_user else None)
        or existing_booking.get("driverName")
        or "Driver"
    )

    now = datetime.utcnow().replace(microsecond=0).isoformat() + "Z"
    update_doc = {
        "status": "accepted",
        "legacyStatus": "confirmed",
        "assignedAt": now,
        "acceptedByName": accepted_by_name,
        "driverCompanyName": company_name or accepted_by_name,
        "tracking.stage": TRACKING_STAGE_DRIVER_EN_ROUTE,
        "tracking.isOnline": False,
        "tracking.lastSeenAt": now,
        "updatedAt": now,
    }

    updated_booking = await bookings_collection.find_one_and_update(
        {"_id": booking_object_id, "status": "pending", "driverUserId": driver_user_id},
        {"$set": update_doc},
        return_document=ReturnDocument.AFTER,
    )
    if not updated_booking:
        raise HTTPException(status_code=409, detail="Request already taken by another user")

    customer_notice = f"Your request has been accepted by {update_doc['driverCompanyName']}."

    return {
        "message": "You have successfully accepted the request.",
        "customerMessage": customer_notice,
        "booking": _serialize_booking_for_agency(updated_booking),
    }


@app.post("/api/agency/bookings/{booking_id}/driver-link")
@app.post("/api/driver/bookings/{booking_id}/driver-link")
async def create_driver_tracking_link(
    booking_id: str,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))
    booking_object_id = _parse_object_id(booking_id, "booking_id")

    booking = await bookings_collection.find_one({"_id": booking_object_id})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if str(booking.get("driverUserId") or "") != driver_user_id:
        raise HTTPException(status_code=403, detail="You are not assigned to this booking")

    booking_status = _clean(str(booking.get("status") or "").lower()) or ""
    if booking_status in {"completed", "cancelled"}:
        raise HTTPException(status_code=409, detail="Tracking link is unavailable for completed/cancelled booking")

    token = _create_expiring_token(
        {
            "sub": driver_user_id,
            "role": "agency",
            "scope": TRACKING_DRIVER_SCOPE,
            "tripId": booking_id,
        },
        TRACKING_TOKEN_EXPIRES_MINUTES,
    )
    token_hash = _token_sha256(token)

    issued_at = datetime.utcnow().replace(microsecond=0)
    expires_at = issued_at + timedelta(minutes=TRACKING_TOKEN_EXPIRES_MINUTES)
    tracking_link = f"{TRACKING_BASE_URL}/driver/track/{booking_id}?token={token}"

    await bookings_collection.update_one(
        {"_id": booking_object_id},
        {
            "$set": {
                "tracking.driverLink": tracking_link,
                "tracking.driverTokenHash": token_hash,
                "tracking.driverTokenIssuedAt": issued_at.isoformat() + "Z",
                "tracking.driverTokenExpiresAt": expires_at.isoformat() + "Z",
                "tracking.stage": _get_tracking_stage(booking),
                "updatedAt": issued_at.isoformat() + "Z",
            }
        },
    )

    return {
        "tripId": booking_id,
        "trackingLink": tracking_link,
        "expiresAt": expires_at.isoformat() + "Z",
    }


@app.get("/api/tracking/trips/{trip_id}/bootstrap")
async def get_driver_tracking_bootstrap(
    trip_id: str,
    token: str = Query(...),
):
    booking_object_id = _parse_object_id(trip_id, "trip_id")
    booking = await bookings_collection.find_one({"_id": booking_object_id})
    if not booking:
        raise HTTPException(status_code=404, detail="Trip not found")

    claims = _decode_access_token(token)
    if claims.get("scope") != TRACKING_DRIVER_SCOPE:
        raise HTTPException(status_code=401, detail="Invalid tracking token scope")
    if str(claims.get("tripId") or "") != trip_id:
        raise HTTPException(status_code=401, detail="Tracking token trip mismatch")
    if str(claims.get("sub") or "") != str(booking.get("driverUserId") or ""):
        raise HTTPException(status_code=401, detail="Tracking token driver mismatch")

    booking_status = _clean(str(booking.get("status") or "").lower()) or ""
    if booking_status in {"completed", "cancelled"}:
        raise HTTPException(status_code=409, detail="Trip is no longer trackable")

    tracking_obj = booking.get("tracking") if isinstance(booking.get("tracking"), dict) else {}
    stored_hash = _clean(tracking_obj.get("driverTokenHash"))
    if stored_hash and stored_hash != _token_sha256(token):
        raise HTTPException(status_code=401, detail="Tracking token has been rotated")

    booking = await _ensure_tracking_locations(booking)
    snapshot = _build_tracking_snapshot(booking)
    return {
        "tripId": trip_id,
        "tracking": snapshot,
    }


@app.get("/api/tracking/trips/{trip_id}")
async def get_trip_tracking_snapshot(
    trip_id: str,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_authenticated_payload(authorization)
    booking_object_id = _parse_object_id(trip_id, "trip_id")
    booking = await bookings_collection.find_one({"_id": booking_object_id})
    if not booking:
        raise HTTPException(status_code=404, detail="Trip not found")

    if not _is_trip_access_allowed_for_payload(booking, payload):
        raise HTTPException(status_code=403, detail="You are not authorized for this trip")

    booking = await _ensure_tracking_locations(booking)
    return {
        "tripId": trip_id,
        "tracking": _build_tracking_snapshot(booking),
    }


@app.patch("/api/agency/bookings/{booking_id}/complete")
@app.patch("/api/driver/bookings/{booking_id}/complete")
async def complete_agency_booking(
    booking_id: str,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))
    booking_object_id = _parse_object_id(booking_id, "booking_id")
    booking = await bookings_collection.find_one({"_id": booking_object_id})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if str(booking.get("driverUserId") or "") != driver_user_id:
        raise HTTPException(status_code=403, detail="You are not assigned to this booking")
    booking_status = _clean(str(booking.get("status") or "").lower()) or ""
    if booking_status == "cancelled":
        raise HTTPException(status_code=409, detail="Cancelled booking cannot be completed")

    now_iso = datetime.utcnow().replace(microsecond=0).isoformat() + "Z"
    tracking_obj = booking.get("tracking") if isinstance(booking.get("tracking"), dict) else {}
    existing_events = tracking_obj.get("events")
    if not isinstance(existing_events, list):
        existing_events = []
    if not existing_events or existing_events[-1].get("stage") != TRACKING_STAGE_COMPLETED:
        existing_events.append({"stage": TRACKING_STAGE_COMPLETED, "at": now_iso})
    updated = await bookings_collection.find_one_and_update(
        {"_id": booking_object_id},
        {
            "$set": {
                "status": "completed",
                "legacyStatus": "completed",
                "tracking.stage": TRACKING_STAGE_COMPLETED,
                "tracking.completedAt": now_iso,
                "tracking.isOnline": False,
                "tracking.lastSeenAt": now_iso,
                "tracking.events": existing_events[-30:],
                "updatedAt": now_iso,
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        raise HTTPException(status_code=500, detail="Unable to complete booking")

    await sio.emit(
        "tracking:stage",
        {"tripId": booking_id, "stage": TRACKING_STAGE_COMPLETED, "at": now_iso},
        room=f"trip:{booking_id}",
    )
    return {
        "message": "Booking marked as completed",
        "booking": _serialize_booking_for_agency(updated),
    }


@app.get("/api/agency/bookings/{booking_id}/support-context")
@app.get("/api/driver/bookings/{booking_id}/support-context")
async def get_agency_booking_support_context(
    booking_id: str,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))
    booking = await _get_completed_booking_for_support(booking_id, "agency", driver_user_id)
    return await _build_booking_support_context(booking, "agency")


@app.post("/api/agency/bookings/{booking_id}/support")
@app.post("/api/driver/bookings/{booking_id}/support")
async def create_agency_booking_support_request(
    booking_id: str,
    support_request: BookingSupportCreateModel,
    authorization: Optional[str] = Header(default=None),
):
    payload = _require_agency_payload(authorization)
    driver_user_id = str(payload.get("sub"))
    booking = await _get_completed_booking_for_support(booking_id, "agency", driver_user_id)
    context = await _build_booking_support_context(booking, "agency")
    message = _clean(support_request.message)
    if not message:
        raise HTTPException(status_code=400, detail="Message is required")
    if len(message) > 2000:
        raise HTTPException(status_code=400, detail="Message must be 2000 characters or less")

    now_iso = datetime.utcnow().replace(microsecond=0).isoformat() + "Z"
    complaint_payload = {
        "type": "booking_support",
        "status": "open",
        "bookingId": str(booking.get("_id")),
        "bookingStatus": booking.get("status"),
        "booking": context.get("booking"),
        "submittedBy": context.get("submittedBy"),
        "oppositeParty": context.get("oppositeParty"),
        "message": message,
        "createdAt": now_iso,
        "updatedAt": now_iso,
        "resolvedAt": None,
        "resolvedBy": None,
    }
    insert_result = await complaints_collection.insert_one(complaint_payload)
    created_complaint = await complaints_collection.find_one({"_id": insert_result.inserted_id})
    return {
        "message": "Support request sent to admin",
        "complaint": _serialize_complaint(created_complaint or complaint_payload),
    }


async def _tracking_emit_snapshot_to_sid(sid: str, booking: Dict[str, Any]) -> None:
    await sio.emit(
        "tracking:snapshot",
        {
            "tripId": str(booking.get("_id")),
            "tracking": _build_tracking_snapshot(booking),
        },
        to=sid,
    )


def _tracking_can_emit(sid: str) -> bool:
    now = datetime.utcnow()
    last_emit = TRACKING_LAST_EMIT_AT.get(sid)
    if isinstance(last_emit, datetime):
        elapsed = (now - last_emit).total_seconds()
        if elapsed < TRACKING_RATE_LIMIT_SECONDS:
            return False
    TRACKING_LAST_EMIT_AT[sid] = now
    return True


@sio.event
async def connect(sid: str, environ: Dict[str, Any], auth: Optional[Dict[str, Any]]) -> bool:
    auth_payload = auth if isinstance(auth, dict) else {}
    raw_token = _clean(auth_payload.get("token"))
    trip_id = _clean(auth_payload.get("tripId"))
    role = (_clean(auth_payload.get("role")) or "watcher").lower()

    if not raw_token or not trip_id:
        return False

    booking_object_id = _safe_object_id(trip_id)
    if booking_object_id is None:
        return False
    booking = await bookings_collection.find_one({"_id": booking_object_id})
    if not booking:
        return False

    try:
        decoded = _decode_access_token(raw_token)
    except HTTPException:
        return False

    session_data: Dict[str, Any] = {
        "tripId": trip_id,
        "role": role,
    }

    if role == "driver":
        if decoded.get("scope") != TRACKING_DRIVER_SCOPE:
            return False
        if str(decoded.get("tripId") or "") != trip_id:
            return False
        if str(decoded.get("sub") or "") != str(booking.get("driverUserId") or ""):
            return False

        tracking_obj = booking.get("tracking") if isinstance(booking.get("tracking"), dict) else {}
        stored_hash = _clean(tracking_obj.get("driverTokenHash"))
        if stored_hash and stored_hash != _token_sha256(raw_token):
            return False

        booking_status = _clean(str(booking.get("status") or "").lower()) or ""
        if booking_status in {"completed", "cancelled"}:
            return False

        session_data["driverUserId"] = str(decoded.get("sub"))
        active_sids = TRACKING_DRIVER_SIDS.get(trip_id, set())
        for previous_sid in list(active_sids):
            if previous_sid != sid:
                try:
                    await sio.disconnect(previous_sid)
                except Exception as exc:
                    logger.debug("Failed to disconnect stale driver sid %s for trip %s: %s", previous_sid, trip_id, exc)
        TRACKING_DRIVER_SIDS[trip_id] = {sid}
    else:
        if not _is_trip_access_allowed_for_payload(booking, decoded):
            return False
        session_data["userId"] = str(decoded.get("sub") or "")
        session_data["appRole"] = _normalize_account_role(decoded.get("role"))

    await sio.save_session(sid, session_data)
    await sio.enter_room(sid, f"trip:{trip_id}")

    now_iso = datetime.utcnow().replace(microsecond=0).isoformat() + "Z"
    if role == "driver":
        await bookings_collection.update_one(
            {"_id": booking_object_id},
            {
                "$set": {
                    "tracking.isOnline": True,
                    "tracking.lastSeenAt": now_iso,
                    "tracking.stage": _get_tracking_stage(booking),
                    "updatedAt": now_iso,
                }
            },
        )
        booking = await bookings_collection.find_one({"_id": booking_object_id}) or booking

    await _tracking_emit_snapshot_to_sid(sid, booking)
    return True


@sio.event
async def disconnect(sid: str) -> None:
    TRACKING_LAST_EMIT_AT.pop(sid, None)

    try:
        session = await sio.get_session(sid)
    except Exception:
        return
    if not isinstance(session, dict):
        return

    trip_id = _clean(session.get("tripId"))
    if not trip_id:
        return

    if session.get("role") == "driver":
        active_sids = TRACKING_DRIVER_SIDS.get(trip_id, set())
        if sid in active_sids:
            active_sids.discard(sid)
        if active_sids:
            TRACKING_DRIVER_SIDS[trip_id] = active_sids
            return
        TRACKING_DRIVER_SIDS.pop(trip_id, None)

        booking_object_id = _safe_object_id(trip_id)
        if booking_object_id is None:
            return
        now_iso = datetime.utcnow().replace(microsecond=0).isoformat() + "Z"
        await bookings_collection.update_one(
            {"_id": booking_object_id},
            {"$set": {"tracking.isOnline": False, "tracking.lastSeenAt": now_iso, "updatedAt": now_iso}},
        )
        await sio.emit(
            "tracking:offline",
            {"tripId": trip_id, "offline": True, "at": now_iso},
            room=f"trip:{trip_id}",
        )


@sio.on("tracking:location")
async def handle_driver_tracking_location(sid: str, payload: Dict[str, Any]) -> None:
    if not _tracking_can_emit(sid):
        return

    try:
        session = await sio.get_session(sid)
    except Exception:
        return
    if not isinstance(session, dict):
        return
    if session.get("role") != "driver":
        return

    trip_id = _clean(session.get("tripId"))
    if not trip_id:
        return

    latitude = _parse_coordinate(payload.get("lat"))
    longitude = _parse_coordinate(payload.get("lng"))
    if latitude is None or longitude is None:
        return
    if not (-90.0 <= latitude <= 90.0 and -180.0 <= longitude <= 180.0):
        return

    booking_object_id = _safe_object_id(trip_id)
    if booking_object_id is None:
        return
    booking = await bookings_collection.find_one({"_id": booking_object_id})
    if not booking:
        return

    points = _extract_tracking_locations(booking)
    distance_to_pickup: Optional[float] = None
    distance_to_drop: Optional[float] = None
    pickup_location = points["pickup"]
    drop_location = points["drop"]
    if pickup_location:
        distance_to_pickup = _haversine_meters(
            latitude,
            longitude,
            pickup_location["lat"],
            pickup_location["lng"],
        )
    if drop_location:
        distance_to_drop = _haversine_meters(
            latitude,
            longitude,
            drop_location["lat"],
            drop_location["lng"],
        )

    stage_events = _resolve_pickup_stage_events(trip_id, distance_to_pickup)
    now_iso = datetime.utcnow().replace(microsecond=0).isoformat() + "Z"
    tracking_stage = _get_tracking_stage(booking)
    next_status = booking.get("status")
    current_status = _clean(str(booking.get("status") or "").lower()) or ""

    for stage_event in stage_events:
        tracking_stage = stage_event
        if stage_event == TRACKING_STAGE_PICKUP_ARRIVED:
            next_status = "pickup_started"
        elif stage_event == TRACKING_STAGE_PICKUP_NEAR and _clean(str(next_status or "").lower()) in {"accepted", "confirmed"}:
            next_status = "driver_en_route"

    # Move to transit once pickup has started and vehicle exits pickup perimeter.
    if (
        current_status in {"pickup_started", "pickup_arrived"}
        and distance_to_pickup is not None
        and distance_to_pickup > TRACKING_PICKUP_NEAR_METERS
    ):
        next_status = "in_transit"
        tracking_stage = TRACKING_STAGE_IN_TRANSIT

    location_payload = {
        "lat": round(latitude, 7),
        "lng": round(longitude, 7),
        "accuracy": _parse_coordinate(payload.get("accuracy")),
        "speed": _parse_coordinate(payload.get("speed")),
        "heading": _parse_coordinate(payload.get("heading")),
        "timestamp": payload.get("timestamp") or now_iso,
    }

    update_doc: Dict[str, Any] = {
        "tracking.lastLocation": location_payload,
        "tracking.lastSeenAt": now_iso,
        "tracking.isOnline": True,
        "tracking.stage": tracking_stage,
        "updatedAt": now_iso,
    }
    if next_status:
        update_doc["status"] = next_status

    if stage_events:
        existing_events = booking.get("tracking", {}).get("events")
        if not isinstance(existing_events, list):
            existing_events = []
        for stage_event in stage_events:
            existing_events.append({"stage": stage_event, "at": now_iso})
        update_doc["tracking.events"] = existing_events[-30:]

    await bookings_collection.update_one({"_id": booking_object_id}, {"$set": update_doc})

    await sio.emit(
        "tracking:update",
        {
            "tripId": trip_id,
            "location": location_payload,
            "stage": tracking_stage,
            "distanceToPickupMeters": round(distance_to_pickup, 1) if distance_to_pickup is not None else None,
            "distanceToDropMeters": round(distance_to_drop, 1) if distance_to_drop is not None else None,
            "status": next_status,
        },
        room=f"trip:{trip_id}",
    )

    if stage_events:
        for stage_event in stage_events:
            await sio.emit(
                "tracking:stage",
                {"tripId": trip_id, "stage": stage_event, "at": now_iso},
                room=f"trip:{trip_id}",
            )


async def _tracking_offline_monitor() -> None:
    while True:
        try:
            now = datetime.utcnow()
            threshold_time = now - timedelta(seconds=TRACKING_OFFLINE_GRACE_SECONDS)
            threshold_iso = threshold_time.replace(microsecond=0).isoformat() + "Z"
            cursor = bookings_collection.find(
                {
                    "tracking.isOnline": True,
                    "tracking.lastSeenAt": {"$lt": threshold_iso},
                    "status": {"$nin": ["completed", "cancelled"]},
                },
                {"_id": 1},
            ).limit(50)
            stale_bookings = await cursor.to_list(length=50)
            if stale_bookings:
                now_iso = now.replace(microsecond=0).isoformat() + "Z"
                for stale in stale_bookings:
                    booking_id = stale.get("_id")
                    if not isinstance(booking_id, ObjectId):
                        continue
                    trip_id = str(booking_id)
                    await bookings_collection.update_one(
                        {"_id": booking_id},
                        {"$set": {"tracking.isOnline": False, "tracking.lastSeenAt": now_iso, "updatedAt": now_iso}},
                    )
                    await sio.emit(
                        "tracking:offline",
                        {"tripId": trip_id, "offline": True, "at": now_iso},
                        room=f"trip:{trip_id}",
                    )
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Tracking offline monitor iteration failed: %s", exc)
        await asyncio.sleep(6.0)

# ======================================
# ADMIN AGENCY VERIFICATION APIs
# ======================================

@app.get("/api/admin/agency-profiles")
@app.get("/api/admin/driver-profiles")
async def list_agency_profiles_for_admin(
    status: str = Query(default="pending"),
    includeDocuments: bool = Query(default=True),
    authorization: Optional[str] = Header(default=None),
):
    _require_admin_payload(authorization)

    normalized_status = _clean(status.lower() if status else None) or "pending"
    allowed_statuses = {"all", "pending", "approved", "rejected"}
    if normalized_status not in allowed_statuses:
        raise HTTPException(status_code=400, detail="Invalid status filter")

    query: Dict[str, Any] = {}
    if normalized_status != "all":
        query["verificationStatus"] = normalized_status

    cursor = agency_profiles_collection.find(query).sort("submittedAt", -1)
    profiles = await cursor.to_list(length=500)

    return {
        "count": len(profiles),
        "profiles": [
            _serialize_agency_profile(
                profile,
                include_documents=includeDocuments,
                include_document_data=False,
            )
            for profile in profiles
        ],
    }


@app.get("/api/admin/agency-profiles/{profile_id}")
@app.get("/api/admin/driver-profiles/{profile_id}")
async def get_agency_profile_for_admin(
    profile_id: str,
    authorization: Optional[str] = Header(default=None),
):
    _require_admin_payload(authorization)
    profile_object_id = _parse_object_id(profile_id, "profile_id")

    profile = await agency_profiles_collection.find_one({"_id": profile_object_id})
    if not profile:
        raise HTTPException(status_code=404, detail="Agency profile not found")

    return {
        "profile": _serialize_agency_profile(
            profile,
            include_documents=True,
            include_document_data=False,
        )
    }


@app.patch("/api/admin/agency-profiles/{profile_id}/status")
@app.patch("/api/admin/driver-profiles/{profile_id}/status")
async def review_agency_profile(
    profile_id: str,
    review_input: AgencyProfileReviewModel,
    authorization: Optional[str] = Header(default=None),
):
    admin_payload = _require_admin_payload(authorization)
    profile_object_id = _parse_object_id(profile_id, "profile_id")

    now = datetime.utcnow()
    review_note = _clean(review_input.reviewNote)

    update_result = await agency_profiles_collection.update_one(
        {"_id": profile_object_id},
        {
            "$set": {
                "verificationStatus": review_input.status,
                "reviewNote": review_note,
                "reviewedBy": admin_payload.get("email") or "admin",
                "reviewedAt": now,
                "updatedAt": now,
            }
        },
    )

    if update_result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Agency profile not found")

    updated_profile = await agency_profiles_collection.find_one({"_id": profile_object_id})
    driver_user_id = updated_profile.get("driverUserId")
    if driver_user_id:
        await _set_agency_profile_status(driver_user_id, review_input.status)

    message = (
        "Agency profile approved successfully"
        if review_input.status == "approved"
        else "Agency profile rejected successfully"
    )

    return {
        "message": message,
        "profile": _serialize_agency_profile(
            updated_profile,
            include_documents=True,
            include_document_data=False,
        ),
    }


# ======================================
# ADMIN CUSTOMER VERIFICATION APIs
# ======================================

@app.get("/api/admin/customer-profiles")
async def list_customer_profiles_for_admin(
    status: str = Query(default="pending"),
    includeDocuments: bool = Query(default=True),
    authorization: Optional[str] = Header(default=None),
):
    _require_admin_payload(authorization)

    normalized_status = _clean(status.lower() if status else None) or "pending"
    allowed_statuses = {"all", "pending", "approved", "rejected"}
    if normalized_status not in allowed_statuses:
        raise HTTPException(status_code=400, detail="Invalid status filter")

    query: Dict[str, Any] = {}
    if normalized_status != "all":
        query["verificationStatus"] = normalized_status

    cursor = customer_profiles_collection.find(query).sort("submittedAt", -1)
    profiles = await cursor.to_list(length=500)

    return {
        "count": len(profiles),
        "profiles": [
            _serialize_customer_profile(
                profile,
                include_documents=includeDocuments,
                include_document_data=False,
            )
            for profile in profiles
        ],
    }


@app.get("/api/admin/customer-profiles/{profile_id}")
async def get_customer_profile_for_admin(
    profile_id: str,
    authorization: Optional[str] = Header(default=None),
):
    _require_admin_payload(authorization)
    profile_object_id = _parse_object_id(profile_id, "profile_id")

    profile = await customer_profiles_collection.find_one({"_id": profile_object_id})
    if not profile:
        raise HTTPException(status_code=404, detail="Customer profile not found")

    return {
        "profile": _serialize_customer_profile(
            profile,
            include_documents=True,
            include_document_data=False,
        )
    }


@app.patch("/api/admin/customer-profiles/{profile_id}/status")
async def review_customer_profile(
    profile_id: str,
    review_input: CustomerProfileReviewModel,
    authorization: Optional[str] = Header(default=None),
):
    admin_payload = _require_admin_payload(authorization)
    profile_object_id = _parse_object_id(profile_id, "profile_id")

    now = datetime.utcnow()
    review_note = _clean(review_input.reviewNote)

    update_result = await customer_profiles_collection.update_one(
        {"_id": profile_object_id},
        {
            "$set": {
                "verificationStatus": review_input.status,
                "reviewNote": review_note,
                "reviewedBy": admin_payload.get("email") or "admin",
                "reviewedAt": now,
                "updatedAt": now,
            }
        },
    )

    if update_result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Customer profile not found")

    updated_profile = await customer_profiles_collection.find_one({"_id": profile_object_id})
    customer_user_id = updated_profile.get("customerUserId")
    if customer_user_id:
        await _set_customer_profile_status(customer_user_id, review_input.status)

    message = (
        "Customer profile approved successfully"
        if review_input.status == "approved"
        else "Customer profile rejected successfully"
    )

    return {
        "message": message,
        "profile": _serialize_customer_profile(
            updated_profile,
            include_documents=True,
            include_document_data=False,
        ),
    }



asgi_app = socketio.ASGIApp(
    sio,
    other_asgi_app=app,
    socketio_path=SOCKET_IO_PATH,
)
application = asgi_app


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(asgi_app, host="0.0.0.0", port=int(os.getenv("PORT", "5000")))

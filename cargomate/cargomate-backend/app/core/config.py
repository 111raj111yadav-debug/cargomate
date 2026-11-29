"""Centralized environment and runtime configuration."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Dict, List

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[2]
ENV_PATH = BASE_DIR / ".env"
load_dotenv(ENV_PATH)

# Core environment values.
MONGO_URI = os.getenv("MONGO_URI")

PROFILE_DOCUMENT_BUCKET = os.getenv("PROFILE_DOCUMENT_BUCKET", "profile_documents")

# CORS / socket configuration.
TRACKING_OFFLINE_GRACE_SECONDS = 20.0
SOCKET_IO_PATH = "socket.io"
CORS_ORIGINS_ENV = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173",
)
CORS_ORIGINS: List[str] = [
    origin.strip() for origin in CORS_ORIGINS_ENV.split(",") if origin.strip()
]

# Auth configuration.
JWT_SECRET = os.getenv("JWT_SECRET", "change-this-jwt-secret-in-production")
JWT_EXPIRES_MINUTES = int(os.getenv("JWT_EXPIRES_MINUTES", "1440"))
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@gmail.com").strip().lower()
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "admin@123")
ADMIN_DISPLAY_NAME = (
    os.getenv("ADMIN_DISPLAY_NAME", "CargoMate Admin").strip() or "CargoMate Admin"
)

# Tracking configuration.
TRACKING_BASE_URL = os.getenv("TRACKING_BASE_URL", "http://localhost:5173").rstrip("/")
TRACKING_TOKEN_EXPIRES_MINUTES = max(
    int(os.getenv("TRACKING_TOKEN_EXPIRES_MINUTES", "720")),
    5,
)
TRACKING_DRIVER_SCOPE = "driver_track"
TRACKING_STAGE_PENDING = "PENDING"
TRACKING_STAGE_DRIVER_EN_ROUTE = "DRIVER_EN_ROUTE"
TRACKING_STAGE_PICKUP_NEAR = "PICKUP_NEAR"
TRACKING_STAGE_PICKUP_ARRIVED = "PICKUP_ARRIVED"
TRACKING_STAGE_IN_TRANSIT = "IN_TRANSIT"
TRACKING_STAGE_COMPLETED = "COMPLETED"
TRACKING_DWELL_SECONDS = 10.0
TRACKING_MIN_DISTANCE_METERS = 8.0
TRACKING_PICKUP_NEAR_METERS = 500.0
TRACKING_PICKUP_ARRIVED_METERS = 50.0
TRACKING_RATE_LIMIT_SECONDS = 1.8

# Maps/proxy configuration.
MAPS_PROXY_TIMEOUT_SECONDS = 8.0
GOOGLE_MAPS_API_KEY = (os.getenv("GOOGLE_MAPS_API_KEY") or "").strip() or None
PICKUP_MATCH_RADIUS_KM = 120.0


def as_dict() -> Dict[str, Any]:
    return {
        name: value
        for name, value in globals().items()
        if name.isupper() or name in {"BASE_DIR", "ENV_PATH"}
    }


__all__ = [
    "ADMIN_DISPLAY_NAME",
    "ADMIN_EMAIL",
    "ADMIN_PASSWORD",
    "BASE_DIR",
    "CORS_ORIGINS",
    "CORS_ORIGINS_ENV",
    "ENV_PATH",
    "GOOGLE_MAPS_API_KEY",
    "JWT_EXPIRES_MINUTES",
    "JWT_SECRET",
    "MAPS_PROXY_TIMEOUT_SECONDS",
    "MONGO_URI",
    "PICKUP_MATCH_RADIUS_KM",
    "PROFILE_DOCUMENT_BUCKET",
    "SOCKET_IO_PATH",
    "TRACKING_BASE_URL",
    "TRACKING_DRIVER_SCOPE",
    "TRACKING_DWELL_SECONDS",
    "TRACKING_MIN_DISTANCE_METERS",
    "TRACKING_OFFLINE_GRACE_SECONDS",
    "TRACKING_PICKUP_ARRIVED_METERS",
    "TRACKING_PICKUP_NEAR_METERS",
    "TRACKING_RATE_LIMIT_SECONDS",
    "TRACKING_STAGE_COMPLETED",
    "TRACKING_STAGE_DRIVER_EN_ROUTE",
    "TRACKING_STAGE_IN_TRANSIT",
    "TRACKING_STAGE_PENDING",
    "TRACKING_STAGE_PICKUP_ARRIVED",
    "TRACKING_STAGE_PICKUP_NEAR",
    "TRACKING_TOKEN_EXPIRES_MINUTES",
    "as_dict",
]

"""Typed collection accessors (compatibility wrapper)."""

from __future__ import annotations

from typing import Any

from app.legacy import server_impl as legacy


def get_users_collection() -> Any:
    return legacy.users_collection


def get_vehicles_collection() -> Any:
    return legacy.vehicles_collection


def get_trips_collection() -> Any:
    return legacy.trips_collection


def get_bookings_collection() -> Any:
    return legacy.bookings_collection


def get_agency_profiles_collection() -> Any:
    return legacy.agency_profiles_collection


def get_customer_profiles_collection() -> Any:
    return legacy.customer_profiles_collection


def get_complaints_collection() -> Any:
    return legacy.complaints_collection


def get_profile_documents_bucket() -> Any:
    return legacy.profile_documents_bucket


__all__ = [
    "get_agency_profiles_collection",
    "get_bookings_collection",
    "get_complaints_collection",
    "get_customer_profiles_collection",
    "get_profile_documents_bucket",
    "get_trips_collection",
    "get_users_collection",
    "get_vehicles_collection",
]


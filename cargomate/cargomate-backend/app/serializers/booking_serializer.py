"""Booking serializer wrappers."""

from app.legacy.server_impl import (
    _serialize_booking_for_admin,
    _serialize_booking_for_agency,
    _serialize_booking_for_customer,
)

serialize_booking_for_admin = _serialize_booking_for_admin
serialize_booking_for_agency = _serialize_booking_for_agency
serialize_booking_for_customer = _serialize_booking_for_customer

__all__ = [
    "_serialize_booking_for_admin",
    "_serialize_booking_for_agency",
    "_serialize_booking_for_customer",
    "serialize_booking_for_admin",
    "serialize_booking_for_agency",
    "serialize_booking_for_customer",
]


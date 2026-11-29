"""Profile serializer wrappers."""

from app.legacy.server_impl import _serialize_agency_profile, _serialize_customer_profile

serialize_agency_profile = _serialize_agency_profile
serialize_customer_profile = _serialize_customer_profile

__all__ = [
    "_serialize_agency_profile",
    "_serialize_customer_profile",
    "serialize_agency_profile",
    "serialize_customer_profile",
]


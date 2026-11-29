"""Vehicle serializer wrappers."""

from app.legacy.server_impl import _serialize_transport_for_customer, _serialize_vehicle

serialize_transport_for_customer = _serialize_transport_for_customer
serialize_vehicle = _serialize_vehicle

__all__ = [
    "_serialize_transport_for_customer",
    "_serialize_vehicle",
    "serialize_transport_for_customer",
    "serialize_vehicle",
]


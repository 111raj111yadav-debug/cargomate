"""User serializer wrappers."""

from app.legacy.server_impl import _serialize_user_for_admin

serialize_user_for_admin = _serialize_user_for_admin

__all__ = ["_serialize_user_for_admin", "serialize_user_for_admin"]


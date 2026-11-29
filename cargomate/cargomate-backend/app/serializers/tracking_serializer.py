"""Tracking serializer wrappers."""

from app.legacy.server_impl import _build_tracking_snapshot

serialize_tracking_snapshot = _build_tracking_snapshot

__all__ = ["_build_tracking_snapshot", "serialize_tracking_snapshot"]


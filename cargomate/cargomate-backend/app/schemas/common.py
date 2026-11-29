"""Shared schema and utility definitions."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from bson import ObjectId
from pydantic import BaseModel


class DocumentUploadModel(BaseModel):
    name: Optional[str] = None
    contentType: Optional[str] = None
    size: Optional[int] = 0
    dataUrl: Optional[str] = None
    fileId: Optional[str] = None


def _clean(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _to_iso(value: Any) -> Optional[str]:
    if isinstance(value, datetime):
        return value.replace(microsecond=0).isoformat() + "Z"
    return None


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


def _safe_object_id(value: str) -> Optional[ObjectId]:
    try:
        return ObjectId(value)
    except Exception:
        return None


def _parse_object_id(value: str, field_name: str) -> ObjectId:
    parsed = _safe_object_id(value)
    if not parsed:
        raise ValueError(f"Invalid {field_name}")
    return parsed


__all__ = [
    "DocumentUploadModel",
    "_clean",
    "_parse_object_id",
    "_safe_object_id",
    "_to_bool",
    "_to_float",
    "_to_int",
    "_to_iso",
]

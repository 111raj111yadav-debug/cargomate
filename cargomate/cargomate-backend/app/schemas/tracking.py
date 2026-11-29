"""Tracking models."""

from typing import Optional

from pydantic import BaseModel


class TrackingLocationUpdateModel(BaseModel):
    lat: float
    lng: float
    accuracy: Optional[float] = None
    speed: Optional[float] = None
    heading: Optional[float] = None
    timestamp: Optional[str] = None


__all__ = ["TrackingLocationUpdateModel"]

"""Vehicle request models."""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, Field


class VehicleModel(BaseModel):
    vehicleNumber: str
    type: str
    capacity: int
    driverName: str
    status: str = "available"


class DriverVehicleModel(BaseModel):
    vehicleNumber: str
    vehicleType: Optional[str] = None
    truckType: Optional[str] = None
    operatingCities: Optional[List[str]] = Field(default_factory=list)
    operatingStates: Optional[List[str]] = Field(default_factory=list)
    loadCapacity: int
    source: Optional[str] = None
    destination: Optional[str] = None
    date: Optional[str] = None
    time: Optional[str] = None
    availableFromDate: Optional[str] = None
    availableUntilDate: Optional[str] = None
    lastKnownLat: Optional[float] = None
    lastKnownLng: Optional[float] = None
    price: int
    availableSpace: int
    driverName: str
    driverNumber: str
    driverLicenseNumber: str
    status: str = "active"


class DriverVehicleStatusUpdateModel(BaseModel):
    status: Literal["active", "cancelled", "unavailable"]


__all__ = ["DriverVehicleModel", "DriverVehicleStatusUpdateModel", "VehicleModel"]

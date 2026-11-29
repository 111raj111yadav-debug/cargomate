"""Booking and transport models."""

from __future__ import annotations

from typing import Optional

from pydantic import BaseModel


class TripModel(BaseModel):
    fromCity: str
    toCity: str
    date: str
    vehicleId: str
    price: float


class BookingModel(BaseModel):
    userId: str
    tripId: str
    status: str = "confirmed"


class CustomerBookingRequestModel(BaseModel):
    vehicleId: str
    cargoWeight: Optional[float] = None
    weight: Optional[float] = None
    cargoType: Optional[str] = None
    pickup_full_address: Optional[str] = None
    pickupFullAddress: Optional[str] = None
    pickup_area: Optional[str] = None
    pickupArea: Optional[str] = None
    pickup_city: Optional[str] = None
    pickupCity: Optional[str] = None
    pickup_state: Optional[str] = None
    pickupState: Optional[str] = None
    pickup_pincode: Optional[str] = None
    pickupPincode: Optional[str] = None
    pickup_lat: Optional[str] = None
    pickupLat: Optional[str] = None
    pickup_lng: Optional[str] = None
    pickupLng: Optional[str] = None
    pickup_contact_name: Optional[str] = None
    pickupContactName: Optional[str] = None
    pickup_phone: Optional[str] = None
    pickupPhone: Optional[str] = None
    pickup_date: Optional[str] = None
    pickupDate: Optional[str] = None
    pickup_time_window_from: Optional[str] = None
    pickupTimeWindowFrom: Optional[str] = None
    pickup_time_window_to: Optional[str] = None
    pickupTimeWindowTo: Optional[str] = None
    drop_full_address: Optional[str] = None
    dropFullAddress: Optional[str] = None
    drop_area: Optional[str] = None
    dropArea: Optional[str] = None
    drop_city: Optional[str] = None
    dropCity: Optional[str] = None
    drop_state: Optional[str] = None
    dropState: Optional[str] = None
    drop_pincode: Optional[str] = None
    dropPincode: Optional[str] = None
    drop_lat: Optional[str] = None
    dropLat: Optional[str] = None
    drop_lng: Optional[str] = None
    dropLng: Optional[str] = None
    receiver_name: Optional[str] = None
    receiverName: Optional[str] = None
    receiver_phone: Optional[str] = None
    receiverPhone: Optional[str] = None
    fragile: Optional[bool] = False
    helpers_required: Optional[bool] = False
    helpersRequired: Optional[bool] = False
    paymentMethod: Optional[str] = "cash"


__all__ = ["BookingModel", "CustomerBookingRequestModel", "TripModel"]

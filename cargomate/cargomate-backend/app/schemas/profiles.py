"""Agency and customer profile models."""

from __future__ import annotations

from typing import Dict, Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.common import DocumentUploadModel


class AgencyProfileFormModel(BaseModel):
    fullName: str
    dob: str
    mobile: str
    altMobile: Optional[str] = ""
    aadhaarNumber: str
    panNumber: str
    address: str
    city: str
    state: str
    pincode: str
    experience: int = 0
    routes: Optional[str] = ""
    companyName: str
    ownerName: str
    companyMobile: str
    companyEmail: str
    gstNumber: str
    companyPan: str


class AgencyProfileSubmissionModel(BaseModel):
    formData: AgencyProfileFormModel
    documents: Dict[str, Optional[DocumentUploadModel]] = Field(default_factory=dict)
    termsAccepted: bool = False


class AgencyProfileReviewModel(BaseModel):
    status: Literal["approved", "rejected"]
    reviewNote: Optional[str] = None


class CustomerProfileFormModel(BaseModel):
    fullName: str
    mobile: str
    email: str
    userType: str
    businessName: Optional[str] = ""
    gstNumber: Optional[str] = ""
    businessAddress: Optional[str] = ""
    aadhaarNumber: Optional[str] = ""
    panNumber: Optional[str] = ""


class CustomerProfileSubmissionModel(BaseModel):
    formData: CustomerProfileFormModel
    documents: Dict[str, Optional[DocumentUploadModel]] = Field(default_factory=dict)


class CustomerProfileReviewModel(BaseModel):
    status: Literal["approved", "rejected"]
    reviewNote: Optional[str] = None


__all__ = [
    "AgencyProfileFormModel",
    "AgencyProfileReviewModel",
    "AgencyProfileSubmissionModel",
    "CustomerProfileFormModel",
    "CustomerProfileReviewModel",
    "CustomerProfileSubmissionModel",
]

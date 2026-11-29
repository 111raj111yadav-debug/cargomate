"""Authentication request models."""

from pydantic import BaseModel


class RegisterModel(BaseModel):
    name: str
    email: str
    mobile: str
    password: str
    confirmPassword: str
    role: str


class LoginModel(BaseModel):
    email: str
    password: str


class AdminLoginModel(BaseModel):
    email: str
    password: str


__all__ = ["AdminLoginModel", "LoginModel", "RegisterModel"]

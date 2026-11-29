"""ASGI entrypoint with Socket.IO compatibility wiring."""

from app.main import application as fastapi_application
from app.sockets.server import create_asgi_app

app = fastapi_application
asgi_app = create_asgi_app(fastapi_application)
application = asgi_app

__all__ = ["app", "application", "asgi_app"]

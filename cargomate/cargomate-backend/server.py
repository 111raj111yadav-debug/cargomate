"""Compatibility shim for legacy imports and run commands.

`uvicorn server:app` is still a common local entrypoint, so the exported
`app` must include the Socket.IO wrapper and not only the bare FastAPI app.
"""

from app.asgi import app as fastapi_app, application as socketio_application, asgi_app

app = asgi_app
application = socketio_application

__all__ = ["app", "application", "asgi_app", "fastapi_app"]


if __name__ == "__main__":
    import os
    import uvicorn

    uvicorn.run(asgi_app, host="0.0.0.0", port=int(os.getenv("PORT", "5000")))

import json
from datetime import datetime, timezone
from pathlib import Path
import sys
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.legacy import server_impl as legacy
from fastapi.routing import APIRoute


def _collect_routes() -> List[Dict[str, str]]:
    routes: List[Dict[str, str]] = []
    for route in legacy.app.routes:
        if not isinstance(route, APIRoute):
            continue
        methods = sorted((route.methods or set()) - {"HEAD", "OPTIONS"})
        for method in methods:
            routes.append(
                {
                    "method": method,
                    "path": route.path,
                    "endpoint": route.endpoint.__name__,
                }
            )
    routes.sort(key=lambda item: (item["path"], item["method"], item["endpoint"]))
    return routes


def _collect_socket_events() -> List[Dict[str, str]]:
    events: List[Dict[str, str]] = []
    for namespace, handlers in (legacy.sio.handlers or {}).items():
        for event in handlers.keys():
            events.append({"namespace": namespace, "event": event})
    events.sort(key=lambda item: (item["namespace"], item["event"]))
    return events


def build_contract() -> Dict[str, Any]:
    return {
        "meta": {
            "generated_at_utc": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
            "source": "server.py",
        },
        "http": {
            "route_count": len(_collect_routes()),
            "routes": _collect_routes(),
        },
        "socket": {
            "path": legacy.SOCKET_IO_PATH,
            "events": _collect_socket_events(),
        },
    }


def main() -> int:
    target_dir = ROOT / "contracts"
    target_dir.mkdir(parents=True, exist_ok=True)
    target_file = target_dir / "backend_contract.json"

    contract = build_contract()
    target_file.write_text(json.dumps(contract, indent=2), encoding="utf-8")

    print(f"Contract exported: {target_file}")
    print(f"HTTP routes: {contract['http']['route_count']}")
    print(f"Socket events: {len(contract['socket']['events'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

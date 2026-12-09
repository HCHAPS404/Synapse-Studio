"""Local control API: `POST /command` with `{"name": ..., "args": {...}}`.

Scripts, Neuron and the web UI drive the daemon through this one door. Every request goes
through `CommandDispatcher`, so the allowlist (NE1109), offline checks (NE1111) and the E-STOP
guard (NE1114) apply exactly as they do for relay commands. It binds loopback by default; any
other bind needs a bearer token, and a token set is always checked.
"""

from __future__ import annotations

import asyncio
import dataclasses
import hmac
import json
from enum import Enum
from typing import Any

from synapse_daemon.commands import CommandDispatcher
from synapse_daemon.drivers.base import DriverError
from synapse_daemon.errors import DaemonError

_LOOPBACK = {"127.0.0.1", "::1", "localhost"}
_MAX_BODY = 64 * 1024


def to_jsonable(value: Any) -> Any:
    """Convert command results (Sample, enums, dataclasses) to JSON-safe data."""
    if isinstance(value, Enum):
        return value.value
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return {k: to_jsonable(v) for k, v in dataclasses.asdict(value).items()}
    if isinstance(value, dict):
        return {str(k): to_jsonable(v) for k, v in value.items()}
    if isinstance(value, list | tuple | set | frozenset):
        return [to_jsonable(v) for v in value]
    return value


class ControlServer:
    """Minimal asyncio HTTP server for `POST /command` and `GET /targets`."""

    def __init__(
        self,
        dispatcher: CommandDispatcher,
        *,
        token: str | None = None,
        target_names: list[str] | None = None,
    ) -> None:
        self._dispatcher = dispatcher
        self._token = token
        self._target_names = target_names or []
        self._server: asyncio.AbstractServer | None = None
        self.port = 0

    async def start(self, host: str, port: int) -> None:
        if host not in _LOOPBACK and not self._token:
            raise ValueError("control API bound beyond loopback requires a token")
        self._server = await asyncio.start_server(self._handle, host, port)
        self.port = self._server.sockets[0].getsockname()[1]

    async def stop(self) -> None:
        if self._server is not None:
            self._server.close()
            await self._server.wait_closed()
            self._server = None

    def _authorised(self, headers: dict[str, str]) -> bool:
        if not self._token:
            return True
        given = headers.get("authorization", "")
        return hmac.compare_digest(given, f"Bearer {self._token}")

    async def _handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            status, payload = await self._serve(reader)
        except Exception:  # noqa: BLE001 - never let a bad client kill the server
            status, payload = 400, {"ok": False, "message": "bad request"}
        body = json.dumps(payload).encode()
        writer.write(
            (
                f"HTTP/1.1 {status} X\r\nContent-Type: application/json\r\n"
                f"Content-Length: {len(body)}\r\nConnection: close\r\n\r\n"
            ).encode("latin-1")
            + body
        )
        try:
            await writer.drain()
        finally:
            writer.close()

    async def _serve(self, reader: asyncio.StreamReader) -> tuple[int, dict[str, Any]]:
        request_line = (await reader.readline()).decode("latin-1").split()
        headers: dict[str, str] = {}
        while True:
            line = (await reader.readline()).decode("latin-1")
            if line in ("\r\n", "\n", ""):
                break
            key, _, val = line.partition(":")
            headers[key.strip().lower()] = val.strip()
        if len(request_line) < 2:
            return 400, {"ok": False, "message": "bad request"}
        method, path = request_line[0], request_line[1]
        if not self._authorised(headers):
            return 401, {"ok": False, "message": "unauthorised"}
        if method == "GET" and path == "/targets":
            return 200, {"ok": True, "result": self._target_names}
        if method != "POST" or path != "/command":
            return 404, {"ok": False, "message": "not found"}
        length = int(headers.get("content-length", "0"))
        if length > _MAX_BODY:
            return 413, {"ok": False, "message": "body too large"}
        data = json.loads(await reader.readexactly(length))
        name, args = data.get("name"), data.get("args", {})
        if not isinstance(name, str) or not isinstance(args, dict):
            return 400, {"ok": False, "message": "need name (str) and args (object)"}
        try:
            result = await self._dispatcher.run(name, args)
        except DaemonError as exc:
            return 200, {"ok": False, "code": exc.code.value, "message": exc.message}
        except DriverError as exc:
            return 200, {"ok": False, "code": "driver", "message": str(exc)}
        return 200, {"ok": True, "result": to_jsonable(result)}

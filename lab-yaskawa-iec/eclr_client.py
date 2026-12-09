"""Control client for the MP2600iec runtime channel (port 41100), no MotionWorks needed.

Clean-room: built only from the byte layout recorded in eclr-control-observed.md.

    with EclrClient("192.168.1.1") as plc:
        plc.set_state("warm")            # cold | warm | hot | stop
        plc.write_pilot(0, True)         # O-1
        plc.write_pilots([1, 0, 1, 0])   # O-1..O-4

Scope today: PLC state commands and the four pilot outputs (and the PY_* test flags). Anything
else (servo, other variables) is refused by `write_bool`.
"""

from __future__ import annotations

import socket
from collections.abc import Sequence

from eclr_probe import COMMANDS, frame, read_frame
from eclr_write import PILOTS, open_session, set_output


class EclrClient:
    """One session on the controller. Use as a context manager."""

    def __init__(self, host: str = "192.168.1.1", port: int = 41100) -> None:
        self.host, self.port = host, port
        self._sock: socket.socket | None = None

    def __enter__(self) -> EclrClient:
        self._sock = open_session(self.host, self.port)
        return self

    def __exit__(self, *exc: object) -> None:
        if self._sock is not None:
            try:
                self.all_pilots_off()
            finally:
                self._sock.close()
                self._sock = None

    def _s(self) -> socket.socket:
        if self._sock is None:
            raise RuntimeError("not connected: use `with EclrClient(...)`")
        return self._sock

    def set_state(self, state: str) -> bytes:
        """Send cold/warm/hot/stop. Returns the controller's reply frame."""
        sub, payload = COMMANDS[state]
        self._s().sendall(frame(sub, payload))
        return read_frame(self._s())

    def write_bool(self, name: str, value: bool) -> bytes:
        """Write one allowed BOOL variable (pilots and PY_* flags only)."""
        return set_output(self._s(), name, value)

    def write_pilot(self, index: int, value: bool) -> None:
        self.write_bool(PILOTS[index], value)

    def write_pilots(self, values: Sequence[int | bool]) -> None:
        for i, v in enumerate(values[: len(PILOTS)]):
            self.write_pilot(i, bool(v))

    def all_pilots_off(self) -> None:
        self.write_pilots([0] * len(PILOTS))

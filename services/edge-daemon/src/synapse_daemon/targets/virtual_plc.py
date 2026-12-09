"""A virtual Modbus PLC that behaves like the reference program in `cell_run_probe.st`.

It serves Modbus TCP on a local port with a dict-backed holding-register store. It is not a
Yaskawa emulator. It implements only the RUN/STOP contract that `ModbusPlcTarget` uses, so the
whole chain (target -> E-STOP guard -> registers) can be tested without the controller.

Behaviour (kept identical to the ST program):
- writing `run_code` to the command register starts the program only when the E-STOP is ok;
  otherwise the program stays stopped (interlock on the PLC side too);
- writing `stop_code` stops it;
- the status register reports `1` while running and `0` when stopped.
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import Callable
from typing import Any

from pymodbus.datastore import (
    ModbusDeviceContext,
    ModbusSequentialDataBlock,
    ModbusServerContext,
)
from pymodbus.server import ModbusTcpServer

_WRITE_FUNCTIONS = {6, 16}  # write single / multiple holding registers
_READ_HOLDING = 3


class VirtualPlcContext(ModbusServerContext):
    """Holding-register store plus the program logic on the command register."""

    def __init__(
        self,
        *,
        command_address: int,
        status_address: int,
        estop_ok: Callable[[], bool],
        run_code: int = 1,
        stop_code: int = 0,
        size: int = 64,
    ) -> None:
        # The store is overridden below; the base class only needs a non-empty device.
        super().__init__(
            devices=ModbusDeviceContext(hr=ModbusSequentialDataBlock(1, [0] * 64)), single=True
        )
        # pymodbus wraps a context that has devices in its own simulator and would then bypass the
        # overrides below. Clearing `simdevices` and setting `old_simulator` makes the server use
        # this object directly (the path pymodbus keeps for custom datastores).
        self.simdevices = []
        self.old_simulator = True
        self._regs: dict[int, int] = dict.fromkeys(range(size), 0)
        self._cmd = command_address
        self._status = status_address
        self._estop_ok = estop_ok
        self._run_code = run_code
        self._stop_code = stop_code

    def peek(self, address: int) -> int:
        """Current value of a holding register (test helper, no Modbus traffic)."""
        return self._regs[address]

    async def async_getValues(  # type: ignore[override]
        self, device_id: int, func_code: int, address: int, count: int = 1
    ) -> list[int]:
        # A PLC scans its program continuously; the simulator scans on every read as well, so a
        # change of the E-STOP input is seen by the status register without a new command.
        self._program_scan()
        return [self._regs.get(address + i, 0) for i in range(count)]

    async def async_setValues(  # type: ignore[override]
        self, device_id: int, func_code: int, address: int, values: list[Any]
    ) -> None:
        for offset, value in enumerate(values):
            self._regs[address + offset] = int(value)
        if self._cmd in range(address, address + len(values)):
            self._program_scan()

    def _program_scan(self) -> None:
        command = self._regs[self._cmd]
        if command == self._run_code and self._estop_ok():
            self._regs[self._status] = 1
        elif command == self._stop_code or command == self._run_code:
            self._regs[self._status] = 0
        # RUN with the E-STOP not ok: the program stays in its current state (0 here).


class VirtualPlc:
    """Runs `VirtualPlcContext` on a TCP port. Use as an async context manager."""

    def __init__(self, port: int, context: VirtualPlcContext) -> None:
        self.port = port
        self.context = context
        self._server = ModbusTcpServer(context, address=("127.0.0.1", port))
        self._task: asyncio.Task[None] | None = None

    async def __aenter__(self) -> VirtualPlc:
        self._task = asyncio.create_task(self._server.serve_forever())
        await asyncio.sleep(0.2)  # let it bind
        return self

    async def __aexit__(self, *exc: object) -> None:
        await self._server.shutdown()
        if self._task is not None:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await self._task

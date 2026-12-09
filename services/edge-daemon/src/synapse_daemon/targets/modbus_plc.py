"""A Modbus TCP PLC as a `TargetDriver`.

Scope: telemetry and writable I/O over Modbus TCP (port 502). A Modbus server exposes no program
control, so `deploy`, `set_state` and `compile_or_package` raise `TargetNotSupported`. The tag
map in `DriverConfig.tag_map` sets each register address, so the base address is configured
per project and never hard-coded here.
"""

from __future__ import annotations

import asyncio
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from synapse_daemon.drivers.base import Driver, DriverConfig, DriverError, Sample, Value
from synapse_daemon.drivers.modbus import ModbusTcpDriver
from synapse_daemon.estop import EstopInput
from synapse_daemon.targets.base import (
    Artifact,
    Capability,
    TargetCandidate,
    TargetInfo,
    TargetNotSupported,
    TargetState,
)
from synapse_daemon.targets.safety import check_state_change

_MODBUS_PORT = 502


@dataclass(frozen=True, slots=True)
class StateChannels:
    """Register pair the PLC program must implement for RUN/STOP over Modbus.

    `command_channel` is a writable tag; the program reads the code written there. `status_tag` is
    a readable tag where the program reports the state it is in. Both codes come from the project
    and must match the PLC program exactly.
    """

    command_channel: str
    status_tag: str
    command_codes: Mapping[TargetState, int]
    status_codes: Mapping[int, TargetState]


class ModbusPlcTarget:
    """Modbus TCP target. `scan_hosts` are the addresses `discover` probes."""

    def __init__(
        self,
        target_id: str,
        *,
        vendor_class: str,
        scan_hosts: Sequence[str] = (),
        driver: Driver | None = None,
        state: StateChannels | None = None,
        estop: EstopInput | None = None,
    ) -> None:
        caps = {Capability.DISCOVER, Capability.TELEMETRY, Capability.WRITE_IO}
        # SET_STATE is declared only when the program exposes a command/status register pair
        # AND an E-STOP input is wired. Otherwise set_state raises NE1113 (no silent no-op).
        if state is not None and estop is not None:
            caps.add(Capability.SET_STATE)
        self.info = TargetInfo(
            target_id=target_id,
            kind="plc",
            vendor_class=vendor_class,
            capabilities=frozenset(caps),
        )
        self._scan_hosts = tuple(scan_hosts)
        self._driver: Driver = driver if driver is not None else ModbusTcpDriver()
        self._state = state
        self._estop = estop
        self._cfg: DriverConfig | None = None

    async def discover(self, timeout_s: float) -> list[TargetCandidate]:
        """Probe TCP port 502 on each configured host. Never sends a Modbus request."""

        async def probe(host: str) -> TargetCandidate | None:
            try:
                _, writer = await asyncio.wait_for(
                    asyncio.open_connection(host, _MODBUS_PORT), timeout=timeout_s
                )
            except (TimeoutError, OSError):
                return None
            writer.close()
            await writer.wait_closed()
            return TargetCandidate(address=host, port=_MODBUS_PORT, label=self.info.target_id)

        found = await asyncio.gather(*(probe(h) for h in self._scan_hosts))
        return [c for c in found if c is not None]

    async def connect(self, cfg: DriverConfig) -> None:
        await self._driver.open(cfg)
        self._cfg = cfg

    def compile_or_package(self, ir: bytes) -> Artifact:
        raise TargetNotSupported(self.info.target_id, "compile_or_package")

    async def deploy(self, artifact: Artifact) -> None:
        raise TargetNotSupported(self.info.target_id, "deploy")

    async def set_state(self, state: TargetState) -> TargetState:
        if Capability.SET_STATE not in self.info.capabilities or self._state is None:
            raise TargetNotSupported(self.info.target_id, "set_state")
        if self._cfg is None or self._estop is None:
            raise TargetNotSupported(self.info.target_id, "set_state before connect")
        # The guard runs before any write: a tripped or unknown E-STOP blocks RUN (NE1114).
        check_state_change(self.info.target_id, state, await self._estop.read())
        code = self._state.command_codes.get(state)
        if code is None:
            raise TargetNotSupported(self.info.target_id, f"set_state({state.value})")
        await self.write_io(self._state.command_channel, code)
        status = await self._driver.read(self._state.status_tag)
        if status.value is None:
            raise DriverError(f"target {self.info.target_id!r}: state readback failed")
        reported = self._state.status_codes.get(int(status.value))
        if reported is None:
            raise DriverError(f"target {self.info.target_id!r}: unknown status code {status.value}")
        return reported

    async def read_telemetry(self) -> dict[str, Sample]:
        if self._cfg is None:
            raise TargetNotSupported(self.info.target_id, "read_telemetry before connect")
        return {tag: await self._driver.read(tag) for tag in self._cfg.tag_map}

    async def write_io(self, channel: str, value: Value) -> None:
        # Enforced here, not only in the driver: `_ModbusDriver.write` skips the check when the
        # writable list is empty, so an empty list must not mean "everything writable" (E5.3).
        if self._cfg is None or not self._cfg.is_writable(channel):
            raise DriverError(f"channel {channel!r} is not writable")
        await self._driver.write(channel, value)

    async def disconnect(self) -> None:
        await self._driver.close()
        self._cfg = None

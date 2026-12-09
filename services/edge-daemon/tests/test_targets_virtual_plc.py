"""End-to-end RUN/STOP: ModbusPlcTarget -> E-STOP guard -> Modbus -> VirtualPlc (no hardware)."""

from __future__ import annotations

import socket

import pytest
from pymodbus.client import AsyncModbusTcpClient

from synapse_daemon.drivers.base import DriverConfig, DriverError
from synapse_daemon.errors import DaemonError, ErrorCode
from synapse_daemon.estop import EstopState, SimulatedEstopInput
from synapse_daemon.targets import TargetState
from synapse_daemon.targets.modbus_plc import ModbusPlcTarget, StateChannels
from synapse_daemon.targets.virtual_plc import VirtualPlc, VirtualPlcContext

CMD, STATUS = 1, 0
_STATE = StateChannels(
    command_channel="run_cmd",
    status_tag="status_run",
    command_codes={TargetState.RUN: 1, TargetState.STOP: 0},
    status_codes={0: TargetState.STOP, 1: TargetState.RUN},
)


def _free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


class _Cell:
    """A virtual PLC plus an E-STOP input that the test controls."""

    def __init__(self) -> None:
        self.estop = SimulatedEstopInput(EstopState.RELEASED)
        self.port = _free_port()
        self.context = VirtualPlcContext(
            command_address=CMD,
            status_address=STATUS,
            estop_ok=lambda: self.estop_state_is_ok(),
        )
        self.plc = VirtualPlc(self.port, self.context)

    def estop_state_is_ok(self) -> bool:
        return self.estop_state is EstopState.RELEASED

    @property
    def estop_state(self) -> EstopState:
        return self.estop._state  # the simulated input's current value (test only)


@pytest.fixture
async def cell() -> _Cell:
    c = _Cell()
    async with c.plc:
        yield c


def _cfg(port: int) -> DriverConfig:
    return DriverConfig(
        name="virtual_plc",
        params={"host": "127.0.0.1", "port": port, "device_id": 1},
        tag_map={
            "run_cmd": {"type": "holding", "address": CMD},
            "status_run": {"type": "holding", "address": STATUS},
        },
        writable=frozenset({"run_cmd"}),
        timeout_s=1.0,
        retries=0,
    )


def _target(cell: _Cell) -> ModbusPlcTarget:
    return ModbusPlcTarget(
        "virtual_plc",
        vendor_class="iec_st",
        state=_STATE,
        estop=SimulatedEstopInput(cell.estop_state),
    )


async def _raw_write(port: int, address: int, value: int) -> None:
    client = AsyncModbusTcpClient("127.0.0.1", port=port, timeout=1)
    await client.connect()
    try:
        await client.write_register(address, value, device_id=1)
    finally:
        client.close()


async def test_run_then_stop_round_trip(cell: _Cell) -> None:
    target = _target(cell)
    await target.connect(_cfg(cell.port))
    try:
        assert await target.set_state(TargetState.RUN) is TargetState.RUN
        assert cell.context.peek(STATUS) == 1
        assert await target.set_state(TargetState.STOP) is TargetState.STOP
        assert cell.context.peek(STATUS) == 0
    finally:
        await target.disconnect()


async def test_daemon_refuses_run_while_estop_tripped_and_writes_nothing(cell: _Cell) -> None:
    cell.estop.set(EstopState.TRIPPED)
    target = ModbusPlcTarget("virtual_plc", vendor_class="iec_st", state=_STATE, estop=cell.estop)
    await target.connect(_cfg(cell.port))
    try:
        with pytest.raises(DaemonError) as exc:
            await target.set_state(TargetState.RUN)
    finally:
        await target.disconnect()
    assert exc.value.code is ErrorCode.STATE_BLOCKED_ESTOP
    assert cell.context.peek(CMD) == 0  # the command register was never written


async def test_plc_interlock_refuses_run_even_if_a_client_writes_it(cell: _Cell) -> None:
    # The program's own interlock: a raw RUN write with the E-STOP tripped leaves the PLC stopped.
    cell.estop.set(EstopState.TRIPPED)
    await _raw_write(cell.port, CMD, 1)
    assert cell.context.peek(STATUS) == 0


async def test_tripping_estop_while_running_stops_the_program(cell: _Cell) -> None:
    target = _target(cell)
    await target.connect(_cfg(cell.port))
    try:
        await target.set_state(TargetState.RUN)
        assert cell.context.peek(STATUS) == 1
        cell.estop.set(EstopState.TRIPPED)
        # The program scans continuously: the status register reflects the trip on the next read.
        status = await target.read_telemetry()
    finally:
        await target.disconnect()
    assert status["status_run"].value == 0


async def test_stop_is_allowed_while_estop_tripped(cell: _Cell) -> None:
    await _raw_write(cell.port, CMD, 1)  # running first, with the E-STOP released
    cell.estop.set(EstopState.TRIPPED)
    target = ModbusPlcTarget("virtual_plc", vendor_class="iec_st", state=_STATE, estop=cell.estop)
    await target.connect(_cfg(cell.port))
    try:
        assert await target.set_state(TargetState.STOP) is TargetState.STOP
    finally:
        await target.disconnect()
    assert cell.context.peek(STATUS) == 0


async def test_unknown_estop_blocks_run(cell: _Cell) -> None:
    cell.estop.set(EstopState.UNKNOWN)
    target = ModbusPlcTarget("virtual_plc", vendor_class="iec_st", state=_STATE, estop=cell.estop)
    await target.connect(_cfg(cell.port))
    try:
        with pytest.raises(DaemonError) as exc:
            await target.set_state(TargetState.RUN)
    finally:
        await target.disconnect()
    assert exc.value.code is ErrorCode.STATE_BLOCKED_ESTOP


async def test_refused_connection_is_reported(cell: _Cell) -> None:
    target = _target(cell)
    with pytest.raises(DriverError):
        await target.connect(_cfg(_free_port()))

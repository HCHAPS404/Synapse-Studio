"""HAL Phase 1 + 2A: the TargetDriver contract on a Modbus TCP PLC, against an in-process server."""

from __future__ import annotations

import asyncio
import contextlib
import socket
from collections.abc import AsyncIterator

import pytest
from pymodbus.client import AsyncModbusTcpClient
from pymodbus.datastore import (
    ModbusDeviceContext,
    ModbusSequentialDataBlock,
    ModbusServerContext,
)
from pymodbus.server import ModbusTcpServer

from synapse_daemon.drivers.base import DriverConfig, DriverError, Quality
from synapse_daemon.errors import DaemonError, ErrorCode
from synapse_daemon.errors import ErrorCode as _EC
from synapse_daemon.estop import EstopState, SimulatedEstopInput
from synapse_daemon.targets import Capability, TargetDriver, TargetNotSupported, TargetState
from synapse_daemon.targets.base import Artifact
from synapse_daemon.targets.modbus_plc import ModbusPlcTarget, StateChannels


def _free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def _context() -> ModbusServerContext:
    # Holding registers: address 0 -> 111, 1 -> 222, 2 -> 333 (pymodbus blocks are 1-based inside).
    device = ModbusDeviceContext(
        co=ModbusSequentialDataBlock(1, [False] * 16),
        hr=ModbusSequentialDataBlock(1, [111, 222, 333] + [0] * 13),
    )
    return ModbusServerContext(devices=device, single=True)


@pytest.fixture
async def server_port() -> AsyncIterator[int]:
    port = _free_port()
    server = ModbusTcpServer(_context(), address=("127.0.0.1", port))
    task = asyncio.create_task(server.serve_forever())
    await asyncio.sleep(0.2)
    try:
        yield port
    finally:
        await server.shutdown()
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await task


def _cfg(port: int) -> DriverConfig:
    return DriverConfig(
        name="plc",
        params={"host": "127.0.0.1", "port": port, "device_id": 1},
        tag_map={
            "status_word": {"type": "holding", "address": 0},
            "setpoint": {"type": "holding", "address": 2},
            "run_cmd": {"type": "holding", "address": 1},
        },
        writable=frozenset({"run_cmd"}),
        timeout_s=1.0,
        retries=0,
    )


def _target() -> ModbusPlcTarget:
    return ModbusPlcTarget("yaskawa_mp2600iec", vendor_class="iec_st")


async def test_satisfies_the_target_contract() -> None:
    assert isinstance(_target(), TargetDriver)


async def test_declares_only_the_supported_capabilities() -> None:
    caps = _target().info.capabilities
    assert caps == {Capability.DISCOVER, Capability.TELEMETRY, Capability.WRITE_IO}


async def test_telemetry_reads_mapped_registers_with_good_quality(server_port: int) -> None:
    target = _target()
    await target.connect(_cfg(server_port))
    try:
        sample = await target.read_telemetry()
    finally:
        await target.disconnect()
    assert sample["status_word"].value == 111
    assert sample["setpoint"].value == 333  # the address comes from the tag map, not the code
    assert all(s.quality is Quality.GOOD for s in sample.values())


async def test_write_to_writable_channel_reads_back(server_port: int) -> None:
    target = _target()
    await target.connect(_cfg(server_port))
    try:
        await target.write_io("run_cmd", 7)
        sample = await target.read_telemetry()
    finally:
        await target.disconnect()
    assert sample["run_cmd"].value == 7


async def test_write_to_non_writable_channel_is_refused(server_port: int) -> None:
    target = _target()
    await target.connect(_cfg(server_port))
    try:
        with pytest.raises(DriverError):
            await target.write_io("status_word", 1)
    finally:
        await target.disconnect()


async def test_empty_writable_list_refuses_every_write(server_port: int) -> None:
    cfg = _cfg(server_port)
    cfg = DriverConfig(
        name=cfg.name, params=cfg.params, tag_map=cfg.tag_map, writable=frozenset(), timeout_s=1.0
    )
    target = _target()
    await target.connect(cfg)
    try:
        with pytest.raises(DriverError):
            await target.write_io("run_cmd", 1)
    finally:
        await target.disconnect()


async def test_undeclared_operations_raise_ne1113() -> None:
    target = _target()
    with pytest.raises(TargetNotSupported) as exc:
        await target.set_state(TargetState.RUN)
    assert exc.value.code is ErrorCode.TARGET_NOT_SUPPORTED
    with pytest.raises(TargetNotSupported):
        await target.deploy(Artifact(kind="st", path=None, sha256="0" * 64))  # type: ignore[arg-type]
    with pytest.raises(TargetNotSupported):
        target.compile_or_package(b"")


async def test_unreachable_controller_fails_connect() -> None:
    target = _target()
    with pytest.raises(DriverError):
        await target.connect(_cfg(_free_port()))


async def test_discover_finds_only_hosts_with_port_502_open(server_port: int) -> None:
    # The server listens on a random port, so it is not 502: discovery must not report it.
    target = ModbusPlcTarget("x", vendor_class="iec_st", scan_hosts=["127.0.0.1"])
    assert await target.discover(timeout_s=0.5) == []


# --- set_state: E-STOP guard and a command/status register pair -------------------------------


_STATE = StateChannels(
    command_channel="run_cmd",
    status_tag="status_word",
    command_codes={TargetState.RUN: 1, TargetState.STOP: 0},
    status_codes={0: TargetState.STOP, 1: TargetState.RUN},
)


def _state_device(status: int) -> tuple[ModbusDeviceContext, ModbusSequentialDataBlock]:
    # Address 0 = status (seeded), address 1 = run command (starts at 0).
    hr = ModbusSequentialDataBlock(1, [status, 0] + [0] * 14)
    device = ModbusDeviceContext(co=ModbusSequentialDataBlock(1, [False] * 16), hr=hr)
    return device, hr


@pytest.fixture
async def state_server() -> AsyncIterator[int]:
    device, _ = _state_device(status=0)
    port = _free_port()
    server = ModbusTcpServer(
        ModbusServerContext(devices=device, single=True), address=("127.0.0.1", port)
    )
    task = asyncio.create_task(server.serve_forever())
    await asyncio.sleep(0.2)
    try:
        yield port
    finally:
        await server.shutdown()
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await task


async def _command_register(port: int) -> int:
    # Read back over Modbus, the same way the target does: no pymodbus internals.
    client = AsyncModbusTcpClient("127.0.0.1", port=port, timeout=1)
    await client.connect()
    try:
        rr = await client.read_holding_registers(1, count=1, device_id=1)
        return rr.registers[0]
    finally:
        client.close()


async def test_set_state_is_undeclared_without_state_channels_and_estop(server_port: int) -> None:
    assert Capability.SET_STATE not in _target().info.capabilities
    target = ModbusPlcTarget("x", vendor_class="iec_st", state=_STATE)  # no E-STOP wired
    assert Capability.SET_STATE not in target.info.capabilities
    with pytest.raises(TargetNotSupported):
        await target.set_state(TargetState.RUN)


async def test_run_is_blocked_while_estop_is_tripped(state_server) -> None:
    port = state_server
    target = ModbusPlcTarget(
        "x", vendor_class="iec_st", state=_STATE, estop=SimulatedEstopInput(EstopState.TRIPPED)
    )
    await target.connect(_cfg_state(port))
    try:
        with pytest.raises(DaemonError) as exc:
            await target.set_state(TargetState.RUN)
    finally:
        await target.disconnect()
    assert exc.value.code is _EC.STATE_BLOCKED_ESTOP
    assert await _command_register(port) == 0  # nothing was written


async def test_run_is_blocked_while_estop_is_unknown(state_server) -> None:
    port = state_server
    target = ModbusPlcTarget(
        "x", vendor_class="iec_st", state=_STATE, estop=SimulatedEstopInput(EstopState.UNKNOWN)
    )
    await target.connect(_cfg_state(port))
    try:
        with pytest.raises(DaemonError) as exc:
            await target.set_state(TargetState.RUN)
    finally:
        await target.disconnect()
    assert exc.value.code is _EC.STATE_BLOCKED_ESTOP
    assert await _command_register(port) == 0


async def test_stop_is_allowed_while_estop_is_tripped(state_server) -> None:
    port = state_server
    target = ModbusPlcTarget(
        "x", vendor_class="iec_st", state=_STATE, estop=SimulatedEstopInput(EstopState.TRIPPED)
    )
    await target.connect(_cfg_state(port))
    try:
        await target.set_state(TargetState.STOP)
    finally:
        await target.disconnect()
    assert await _command_register(port) == 0  # STOP code written


async def test_run_with_released_estop_writes_command_and_returns_reported_state(
    state_server,
) -> None:
    port = state_server
    target = ModbusPlcTarget(
        "x", vendor_class="iec_st", state=_STATE, estop=SimulatedEstopInput(EstopState.RELEASED)
    )
    await target.connect(_cfg_state(port))
    try:
        reported = await target.set_state(TargetState.RUN)
    finally:
        await target.disconnect()
    assert await _command_register(port) == 1
    # The server's status register is seeded at 0 (STOP): the reported state is what the PLC says,
    # not what was requested.
    assert reported is TargetState.STOP


def _cfg_state(port: int) -> DriverConfig:
    cfg = _cfg(port)
    return DriverConfig(
        name=cfg.name,
        params=cfg.params,
        tag_map=cfg.tag_map,
        writable=frozenset({"run_cmd"}),
        timeout_s=1.0,
        retries=0,
    )

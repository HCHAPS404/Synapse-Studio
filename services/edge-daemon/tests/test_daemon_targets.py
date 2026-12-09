"""Daemon wiring: target registry, target_* commands and control API, on a virtual PLC."""

from __future__ import annotations

import asyncio
import json
import socket
from pathlib import Path

import pytest

from synapse_daemon.cli import serve
from synapse_daemon.commands import CommandDispatcher
from synapse_daemon.config import DaemonSettings
from synapse_daemon.control import ControlServer
from synapse_daemon.errors import DaemonError, ErrorCode
from synapse_daemon.estop import EstopState, SimulatedEstopInput
from synapse_daemon.targets.modbus_plc import ModbusPlcTarget, StateChannels
from synapse_daemon.targets.registry import TargetRegistry, load_targets
from synapse_daemon.targets.virtual_plc import VirtualPlc, VirtualPlcContext

pytestmark = pytest.mark.asyncio


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


class _NoDevices:
    def driver_for(self, device: str) -> None:
        return None


def _toml(path: Path, port: int) -> Path:
    f = path / "targets.toml"
    f.write_text(
        f"""
[[target]]
id = "plc1"
host = "127.0.0.1"
port = {port}
vendor_class = "iec_st"
writable = ["cmd"]
[target.tags]
status = {{ type = "holding", address = 1 }}
cmd = {{ type = "holding", address = 2 }}
""",
        encoding="utf-8",
    )
    return f


async def test_loader_rejects_bad_files(tmp_path: Path) -> None:
    bad = tmp_path / "t.toml"
    bad.write_text('[[target]]\nid="a"\nhost="h"\nkind="alien"\n', encoding="utf-8")
    with pytest.raises(ValueError):
        load_targets(bad)
    bad.write_text('[[target]]\nid="a"\nhost="h"\nwritable=["x"]\n', encoding="utf-8")
    with pytest.raises(ValueError):
        load_targets(bad)
    bad.write_text('[[target]]\nhost="h"\n', encoding="utf-8")
    with pytest.raises(ValueError):
        load_targets(bad)


async def test_commands_on_virtual_plc_with_estop(tmp_path: Path) -> None:
    port = _free_port()
    estop = SimulatedEstopInput(EstopState.RELEASED)
    ctx = VirtualPlcContext(
        command_address=2, status_address=1, estop_ok=lambda: estop._state is EstopState.RELEASED
    )
    cfg_file = _toml(tmp_path, port)
    async with VirtualPlc(port, ctx):
        reg = load_targets(cfg_file)
        assert reg.names() == ["plc1"]
        # Declare RUN/STOP in code (needs an E-STOP): swap in a stateful target.
        target = ModbusPlcTarget(
            "plc1",
            vendor_class="iec_st",
            state=StateChannels("cmd", "status", {_S.RUN: 1, _S.STOP: 0}, {1: _S.RUN, 0: _S.STOP}),
            estop=estop,
        )
        reg2 = TargetRegistry()
        reg2.register("plc1", target, reg._configs["plc1"])
        await reg2.connect_all()
        disp = CommandDispatcher(_NoDevices(), reg2)
        info = await disp.run("target_status", {"target": "plc1"})
        assert "set_state" in info["capabilities"]
        assert await disp.run("target_set_state", {"target": "plc1", "state": "RUN"}) == "RUN"
        tel = await disp.run("target_telemetry", {"target": "plc1"})
        assert tel["status"].value == 1
        estop.set(EstopState.TRIPPED)
        assert await disp.run("target_set_state", {"target": "plc1", "state": "STOP"}) == "STOP"
        with pytest.raises(DaemonError) as e:
            await disp.run("target_set_state", {"target": "plc1", "state": "RUN"})
        assert e.value.code is ErrorCode.STATE_BLOCKED_ESTOP
        with pytest.raises(DaemonError) as e2:
            await disp.run("target_status", {"target": "nope"})
        assert e2.value.code is ErrorCode.DEVICE_OFFLINE
        with pytest.raises(DaemonError) as e3:
            await disp.run("target_status", {"target": "plc1", "extra": 1})
        assert e3.value.code is ErrorCode.COMMAND_NOT_ALLOWED
        await reg2.close_all()


async def _post(port: int, body: dict, token: str | None = None) -> dict:
    reader, writer = await asyncio.open_connection("127.0.0.1", port)
    raw = json.dumps(body).encode()
    auth = f"Authorization: Bearer {token}\r\n" if token else ""
    writer.write(
        f"POST /command HTTP/1.1\r\n{auth}Content-Length: {len(raw)}\r\n\r\n".encode() + raw
    )
    await writer.drain()
    data = await reader.read()
    writer.close()
    return json.loads(data.split(b"\r\n\r\n", 1)[1])


async def test_control_api_and_token() -> None:
    reg = TargetRegistry()
    srv = ControlServer(CommandDispatcher(_NoDevices(), reg), token="s3cret")
    await srv.start("127.0.0.1", 0)
    try:
        assert (await _post(srv.port, {"name": "status", "args": {}}))["message"] == "unauthorised"
        ok = await _post(srv.port, {"name": "status", "args": {}}, "s3cret")
        assert ok["ok"] is True
        bad = await _post(srv.port, {"name": "rm_rf", "args": {}}, "s3cret")
        assert bad["code"] == "NE1109"
    finally:
        await srv.stop()
    with pytest.raises(ValueError):
        await ControlServer(CommandDispatcher(_NoDevices(), reg)).start("0.0.0.0", 0)


async def test_serve_reports_offline_target_and_stops(tmp_path: Path, capsys) -> None:
    cfg = _toml(tmp_path, _free_port())  # nothing listening
    settings = DaemonSettings(targets_file=str(cfg), control_port=0)
    stop = asyncio.Event()
    task = asyncio.create_task(serve(settings, stop))
    await asyncio.sleep(1.5)
    stop.set()
    await asyncio.wait_for(task, 5)
    assert "OFFLINE" in capsys.readouterr().out


from synapse_daemon.targets.base import TargetState as _S  # noqa: E402

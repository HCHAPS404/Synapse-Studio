"""The set of targets a daemon manages, and the loader for the `targets.toml` file.

A target file declares controllers. The daemon connects each one at start; a controller that
is unreachable is reported, never invented. RUN/STOP is not enabled from a file: it needs an
E-STOP input wired in code, so a file can only declare telemetry and writable channels.

    [[target]]
    id = "plc1"
    kind = "modbus_plc"
    vendor_class = "iec_st"
    host = "192.168.1.1"
    port = 502
    device_id = 1
    writable = ["run_cmd"]
    [target.tags]
    status_word = { type = "holding", address = 0 }
    run_cmd     = { type = "holding", address = 1 }
"""

from __future__ import annotations

import tomllib
from pathlib import Path
from typing import Any

from synapse_daemon.drivers.base import DriverConfig, DriverError
from synapse_daemon.targets.base import TargetDriver
from synapse_daemon.targets.modbus_plc import ModbusPlcTarget


class TargetRegistry:
    """Named targets plus the config each one connects with."""

    def __init__(self) -> None:
        self._targets: dict[str, TargetDriver] = {}
        self._configs: dict[str, DriverConfig] = {}

    def register(self, name: str, target: TargetDriver, cfg: DriverConfig) -> None:
        """Add a target. A duplicate name is a configuration error."""
        if name in self._targets:
            raise ValueError(f"duplicate target id {name!r}")
        self._targets[name] = target
        self._configs[name] = cfg

    def target_for(self, name: str) -> TargetDriver | None:
        """The target for `name`, or None when it is unknown."""
        return self._targets.get(name)

    def names(self) -> list[str]:
        """Target ids in registration order."""
        return list(self._targets)

    async def connect_all(self) -> dict[str, str | None]:
        """Connect every target. Maps id to None on success or to the failure text."""
        result: dict[str, str | None] = {}
        for name, target in self._targets.items():
            try:
                await target.connect(self._configs[name])
                result[name] = None
            except DriverError as exc:
                result[name] = str(exc)
        return result

    async def close_all(self) -> None:
        """Disconnect every target. Safe when some are not connected."""
        for target in self._targets.values():
            await target.disconnect()


def _build_modbus(entry: dict[str, Any]) -> tuple[TargetDriver, DriverConfig]:
    name = str(entry["id"])
    tags: dict[str, Any] = dict(entry.get("tags", {}))
    cfg = DriverConfig(
        name=name,
        params={
            "host": str(entry["host"]),
            "port": int(entry.get("port", 502)),
            "device_id": int(entry.get("device_id", 1)),
        },
        tag_map=tags,
        writable=frozenset(str(t) for t in entry.get("writable", [])),
        timeout_s=float(entry.get("timeout_s", 2.0)),
        retries=int(entry.get("retries", 2)),
    )
    unknown = cfg.writable - set(tags)
    if unknown:
        raise ValueError(f"target {name!r}: writable names not in tags: {sorted(unknown)}")
    target = ModbusPlcTarget(name, vendor_class=str(entry.get("vendor_class", "generic")))
    return target, cfg


def load_targets(path: str | Path) -> TargetRegistry:
    """Read a targets file. Raises ValueError for anything malformed; nothing is connected."""
    with open(path, "rb") as fh:
        data = tomllib.load(fh)
    registry = TargetRegistry()
    for entry in data.get("target", []):
        if "id" not in entry or "host" not in entry:
            raise ValueError("every [[target]] needs `id` and `host`")
        kind = entry.get("kind", "modbus_plc")
        if kind != "modbus_plc":
            raise ValueError(f"target {entry['id']!r}: unknown kind {kind!r}")
        target, cfg = _build_modbus(entry)
        registry.register(str(entry["id"]), target, cfg)
    return registry

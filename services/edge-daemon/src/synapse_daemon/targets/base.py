"""The `TargetDriver` contract (HAL, Phase 1).

A target is one controller (PLC, MCU, FPGA, robot) seen as a whole: it is discovered, connected,
given a program, started or stopped, and read or written. Tag-level I/O is delegated to a
`Driver` (see `synapse_daemon.drivers.base`); the target adds lifecycle on top of it.

Rules that every implementation keeps:
- An operation a target does not declare in `TargetInfo.capabilities` raises
  `TargetNotSupported` (NE1113). It never silently does nothing.
- A failed read returns a `bad`-quality `Sample`. A value is never guessed.
- `set_state(RUN)` is refused while the E-STOP is tripped or unknown. `STOP` is always allowed.
- `write_io` obeys the tag's `writable` list, the same guard as the command allowlist (E5.3).
- `compile_or_package` does no I/O.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from typing import Protocol, runtime_checkable

from synapse_daemon.drivers.base import DriverConfig, Sample, Value
from synapse_daemon.errors import DaemonError, ErrorCode


class TargetState(StrEnum):
    """Program state a target can be asked to enter."""

    RUN = "RUN"
    STOP = "STOP"
    PAUSE = "PAUSE"
    RESET = "RESET"


class Capability(StrEnum):
    """Operations a target declares it supports."""

    DISCOVER = "discover"
    DEPLOY = "deploy"
    SET_STATE = "set_state"
    TELEMETRY = "telemetry"
    WRITE_IO = "write_io"


@dataclass(frozen=True, slots=True)
class TargetInfo:
    """Static description of a target: identity, kind and what it can do."""

    target_id: str
    kind: str  # plc | mcu | fpga | robot | host (matches the device catalogue)
    vendor_class: str
    capabilities: frozenset[Capability]


@dataclass(frozen=True, slots=True)
class TargetCandidate:
    """A possible target found by `discover`. Not yet trusted or paired."""

    address: str
    port: int
    label: str


@dataclass(frozen=True, slots=True)
class Artifact:
    """A verified program package for one target, ready for `deploy`."""

    kind: str  # backend name, e.g. st, scl, c, verilog
    path: Path
    sha256: str
    entry: str | None = None


class TargetNotSupported(DaemonError):
    """The target does not declare this capability (NE1113)."""

    def __init__(self, target_id: str, operation: str) -> None:
        super().__init__(
            ErrorCode.TARGET_NOT_SUPPORTED,
            f"target {target_id!r} does not support {operation}",
        )


@runtime_checkable
class TargetDriver(Protocol):
    """One controller behind the HAL. Implementations are async and hold no global state."""

    info: TargetInfo

    async def discover(self, timeout_s: float) -> list[TargetCandidate]:
        """Find candidate targets. Raises `TargetNotSupported` if not declared."""
        ...

    async def connect(self, cfg: DriverConfig) -> None:
        """Open the link to the controller. Raises `DriverError` when unreachable."""
        ...

    def compile_or_package(self, ir: bytes) -> Artifact:
        """Package a compiled payload for this target. Pure: no I/O."""
        ...

    async def deploy(self, artifact: Artifact) -> None:
        """Load a verified artifact onto the controller."""
        ...

    async def set_state(self, state: TargetState) -> TargetState:
        """Move the controller to `state` and return the state it reports."""
        ...

    async def read_telemetry(self) -> dict[str, Sample]:
        """Read every mapped tag. Failed reads come back as `bad` samples."""
        ...

    async def write_io(self, channel: str, value: Value) -> None:
        """Write one writable channel. Raises `DriverError` when refused."""
        ...

    async def disconnect(self) -> None:
        """Close the link. Safe to call when already closed."""
        ...

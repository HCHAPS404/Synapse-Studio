"""State-change guard for targets (E-STOP has priority; see `spec/protocols/relay.md`).

`RUN` is allowed only when the E-STOP circuit reports `released`. A tripped or unknown E-STOP
blocks RUN with NE1114 before anything is written to the controller. Every other state is
allowed, so a stop is never refused.
"""

from __future__ import annotations

from synapse_daemon.errors import DaemonError, ErrorCode
from synapse_daemon.estop import EstopState
from synapse_daemon.targets.base import TargetState


class StateBlockedByEstop(DaemonError):
    """RUN refused: the E-STOP is not released (NE1114)."""

    def __init__(self, target_id: str, estop: EstopState) -> None:
        super().__init__(
            ErrorCode.STATE_BLOCKED_ESTOP,
            f"target {target_id!r}: RUN refused, E-STOP is {estop.value}",
        )


def check_state_change(target_id: str, requested: TargetState, estop: EstopState) -> None:
    """Raise `StateBlockedByEstop` when `requested` is RUN and the E-STOP is not released."""
    if requested is TargetState.RUN and estop is not EstopState.RELEASED:
        raise StateBlockedByEstop(target_id, estop)

"""Command line entry point: `synapse-daemon run` and `synapse-daemon pair`.

The runtime wiring (relay client, drivers, LAN server) is filled in across E5.1 to E5.11.
This CLI resolves the settings and reports the run mode so the daemon can be started and its
configuration checked without hardware and without the cloud.
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import sys

from synapse_daemon import __version__
from synapse_daemon.commands import CommandDispatcher
from synapse_daemon.config import DaemonSettings, get_settings
from synapse_daemon.control import ControlServer
from synapse_daemon.lan import run_mode
from synapse_daemon.targets.registry import TargetRegistry, load_targets


class _NoDevices:
    """Device registry with no field-bus devices; targets are served separately."""

    def driver_for(self, device: str) -> None:
        return None


async def serve(settings: DaemonSettings, stop: asyncio.Event | None = None) -> None:
    """Connect the declared targets and serve the control API until `stop` is set."""
    registry = load_targets(settings.targets_file) if settings.targets_file else TargetRegistry()
    outcome = await registry.connect_all()
    for name, err in outcome.items():
        print(f"target {name}: {'connected' if err is None else 'OFFLINE - ' + err}")
    token = settings.control_token.get_secret_value() if settings.control_token else None
    server = ControlServer(
        CommandDispatcher(_NoDevices(), registry), token=token, target_names=registry.names()
    )
    await server.start(settings.control_host, settings.control_port)
    print(f"control API on {settings.control_host}:{server.port}")
    try:
        await (stop or asyncio.Event()).wait()
    finally:
        await server.stop()
        await registry.close_all()


def _run(_: argparse.Namespace) -> int:
    settings = get_settings()
    mode = run_mode(settings)
    print(f"synapse-daemon {__version__}: {mode.description}")
    if settings.is_local_mode():
        print("no service token configured: running offline (LAN only)")
    else:
        print(f"cell={settings.cell_id} relay={settings.relay_url}")
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(serve(settings))
    return 0


def main(argv: list[str] | None = None) -> int:
    """Parse arguments and dispatch. Returns a process exit code."""
    parser = argparse.ArgumentParser(prog="synapse-daemon", description="SYNAPSE Edge Daemon")
    parser.add_argument("--version", action="version", version=__version__)
    sub = parser.add_subparsers(dest="command", required=True)
    run = sub.add_parser("run", help="Run the daemon")
    run.set_defaults(func=_run)

    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())

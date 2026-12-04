"""The `synapse` object the web page reaches over QWebChannel (DQ-R2)."""

from __future__ import annotations

import json
import platform
import shutil
import subprocess

from PySide6.QtCore import QObject, QProcess, Signal, Slot
from PySide6.QtSerialPort import QSerialPortInfo

from . import __version__
from .flashing import FlashError, neuron_bin, prepare


class Bridge(QObject):
    log = Signal(str)
    """One output line of a running flash."""
    finished = Signal(str)
    """JSON `{ok, exitCode}` when a flash ends."""

    def __init__(self) -> None:
        super().__init__()
        self._proc: QProcess | None = None
        self._workdir = None

    @Slot(result=str)
    def info(self) -> str:
        return json.dumps(
            {"app": "synapse-desktop", "version": __version__, "os": platform.system()}
        )

    @Slot(result=str)
    def listPorts(self) -> str:
        ports = [
            {
                "name": p.portName(),
                "description": p.description(),
                "manufacturer": p.manufacturer(),
                "vid": p.vendorIdentifier() if p.hasVendorIdentifier() else None,
                "pid": p.productIdentifier() if p.hasProductIdentifier() else None,
            }
            for p in QSerialPortInfo.availablePorts()
        ]
        return json.dumps(ports)

    @Slot(result=str)
    def neuronVersion(self) -> str:
        exe = neuron_bin()
        if not exe:
            return json.dumps(
                {"ok": False, "error": "neuron CLI not found (set NEURON_BIN)"}
            )
        try:
            out = subprocess.run(
                [exe, "--version"],
                capture_output=True,
                text=True,
                timeout=10,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as e:
            return json.dumps({"ok": False, "error": str(e)})
        return json.dumps({"ok": out.returncode == 0, "version": out.stdout.strip()})

    @Slot(str, str, str, result=str)
    def flash(self, files_json: str, board: str, port: str) -> str:
        """Starts `neuron flash`; returns at once. Progress via `log`, end via `finished`."""
        if self._proc is not None:
            return json.dumps({"ok": False, "error": "a flash is already running"})
        exe = neuron_bin()
        if not exe:
            return json.dumps(
                {"ok": False, "error": "neuron CLI not found (set NEURON_BIN)"}
            )
        try:
            files = json.loads(files_json)
            if not isinstance(files, dict) or not all(
                isinstance(k, str) and isinstance(v, str) for k, v in files.items()
            ):
                raise FlashError("files must be an object of path -> text")
            job = prepare(files, board, port, exe)
        except (FlashError, json.JSONDecodeError) as e:
            return json.dumps({"ok": False, "error": str(e)})

        proc = QProcess(self)
        proc.setProcessChannelMode(QProcess.ProcessChannelMode.MergedChannels)
        proc.readyReadStandardOutput.connect(self._read)
        proc.finished.connect(self._done)
        self._proc, self._workdir = proc, job.workdir
        proc.start(job.program, job.args)
        return json.dumps({"ok": True})

    def _read(self) -> None:
        if self._proc is None:
            return
        data = bytes(self._proc.readAllStandardOutput().data()).decode(
            "utf-8", "replace"
        )
        for line in data.splitlines():
            self.log.emit(line)

    def _done(self, code: int, _status: QProcess.ExitStatus) -> None:
        self._read()
        if self._workdir is not None:
            shutil.rmtree(self._workdir, ignore_errors=True)
        self._proc, self._workdir = None, None
        self.finished.emit(json.dumps({"ok": code == 0, "exitCode": code}))

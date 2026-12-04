"""Building and checking the `neuron flash` command (DQ-R3). No Qt imports here."""

from __future__ import annotations

import os
import re
import shutil
import tempfile
from dataclasses import dataclass
from pathlib import Path, PurePosixPath

_NAME = re.compile(r"^[A-Za-z0-9_./:-]{1,64}$")


class FlashError(ValueError):
    """Invalid flash request (bad port, board or file path)."""


@dataclass(frozen=True)
class FlashJob:
    program: str
    args: list[str]
    workdir: Path


def neuron_bin() -> str | None:
    """`NEURON_BIN`, else `neuron` on PATH."""
    env = os.environ.get("NEURON_BIN")
    if env:
        return env if Path(env).is_file() else None
    return shutil.which("neuron")


def check_name(value: str, what: str) -> str:
    if not isinstance(value, str) or not _NAME.match(value):
        raise FlashError(f"invalid {what}: {value!r}")
    return value


def safe_relpath(name: str) -> PurePosixPath:
    """A project file path that stays inside the temp folder."""
    raw = name.replace("\\", "/")
    segments = raw.split("/")
    if raw.startswith("/") or any(s in ("", ".", "..") for s in segments):
        raise FlashError(f"invalid file path: {name!r}")
    p = PurePosixPath(raw)
    if ":" in p.parts[0]:
        raise FlashError(f"invalid file path: {name!r}")
    return p


def prepare(files: dict[str, str], board: str, port: str, program: str) -> FlashJob:
    """Writes the project files to a fresh temp folder and builds the argument list."""
    check_name(board, "board")
    check_name(port, "port")
    if not files:
        raise FlashError("the project has no files")
    rels = {safe_relpath(k): v for k, v in files.items()}
    workdir = Path(tempfile.mkdtemp(prefix="synapse-flash-"))
    for rel, text in rels.items():
        dest = workdir.joinpath(*rel.parts)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(text, encoding="utf-8")
    return FlashJob(
        program=program,
        args=["flash", str(workdir), "--port", port, "--board", board],
        workdir=workdir,
    )

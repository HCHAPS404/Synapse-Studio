#!/usr/bin/env python3
"""Write BOOL outputs of the cell (pilots) over the eCLR channel, clean-room.

Message layout observed in our capture 8 (MotionWorks "Overwrite" on MO1_DO_01):
  header : 0100 0200 0000 | len(u16) | 0300 0c00 0000 0000
  payload: u32 path_len | 0300 0100 | u32 path_len+8 | path
           | 0300 0000 0100 0200 | 0400 0000 | 0202 | value
  path   : three strings, each u16 (len+1) + ascii + NUL: ProConOS_eCLR, ResGlobalVars, <name>
  value  : ffff = TRUE, 0000 = FALSE.  Reply: 16-byte header + 4 bytes.
Only the pilot outputs and the PY_* test flags below can be written from here.

    python eclr_write.py --seq          # high, low and a variation on DO_00..DO_02
    python eclr_write.py --set MO1_DO_01=1
"""

from __future__ import annotations

import argparse
import socket
import struct
import time
from pathlib import Path

from eclr_probe import read_frame

PILOTS = ("MO1_DO_00", "MO1_DO_01", "MO1_DO_02", "MO1_DO_03")
# Our own test flags (lab programs LadderTest / SFC test); they only move pilots.
FLAGS = ("PY_START", "PY_STOP", "PY_RUN")
ALLOWED = PILOTS + FLAGS


def _s(text: str) -> bytes:
    raw = text.encode("ascii") + b"\0"
    return struct.pack("<H", len(raw)) + raw


def write_frame(name: str, value: bool) -> bytes:
    if name not in ALLOWED:
        raise ValueError(f"{name} is not a variable this tool may write")
    path = _s("ProConOS_eCLR") + _s("ResGlobalVars") + _s(name)
    payload = (
        struct.pack("<I", len(path))
        + bytes.fromhex("0300 0100")
        + struct.pack("<I", len(path) + 8)
        + path
        + bytes.fromhex("0300 0000 0100 0200")
        + bytes.fromhex("0400 0000")
        + bytes.fromhex("0202")
        + (b"\xff\xff" if value else b"\x00\x00")
    )
    head = bytes.fromhex("0100 0200 0000") + struct.pack("<H", len(payload))
    return head + bytes.fromhex("0300 0c00 0000 0000") + payload


def open_session(host: str, port: int) -> socket.socket:
    sock = socket.create_connection((host, port), timeout=5)
    for line in (Path(__file__).with_name("eclr_session_open.hex")).read_text().split():
        sock.sendall(bytes.fromhex(line))
        read_frame(sock)
    return sock


def set_output(sock: socket.socket, name: str, value: bool) -> bytes:
    sock.sendall(write_frame(name, value))
    return read_frame(sock)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="192.168.1.1")
    ap.add_argument("--port", type=int, default=41100)
    ap.add_argument("--set", action="append", default=[], metavar="NAME=0|1")
    ap.add_argument("--seq", action="store_true", help="high, low, then a variation")
    ap.add_argument("--step", type=float, default=1.0, help="seconds between changes")
    a = ap.parse_args()
    with open_session(a.host, a.port) as s:
        steps: list[tuple[str, bool]] = []
        for item in a.set:
            n, v = item.split("=")
            steps.append((n, v == "1"))
        if a.seq:
            for n in PILOTS:  # high, one by one
                steps.append((n, True))
            for n in PILOTS:  # low
                steps.append((n, False))
            for _ in range(3):  # variation: chase 00 -> 01 -> 02
                for n in PILOTS:
                    steps += [(n, True), (n, False)]
        for name, val in steps:
            r = set_output(s, name, val)
            print(f"{name} <- {int(val)}  reply={r[16:].hex()}")
            time.sleep(a.step)
        for n in PILOTS:  # leave all pilots off
            set_output(s, n, False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

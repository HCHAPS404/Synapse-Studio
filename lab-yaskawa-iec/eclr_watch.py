#!/usr/bin/env python3
"""Read-only probe: registers the watch list captured from MotionWorks, then polls its values.

Clean-room: uses only bytes observed in our own capture (eclr_session_open.hex,
eclr_watch_register.hex). Writes nothing to the controller's variables.

    python eclr_watch.py --host 192.168.1.1 --seconds 20
"""

from __future__ import annotations

import argparse
import socket
import struct
import time
from pathlib import Path

from eclr_probe import read_frame

HERE = Path(__file__).parent
# Observed in capture 5 (switches 00, 01, 02 toggled in turn): the byte at these payload
# offsets goes 0 -> 1 while that switch is on. Four entries move together per switch.
SWITCH_OFFSETS = {
    "I-1 (00)": (58, 78, 110, 190),
    "I-2 (01)": (50, 94, 106, 174),
    "I-3 (02)": (26, 46, 70, 134),
}


def poll_frame(handle: bytes) -> bytes:
    return bytes.fromhex("0100020000000200" "0300" "0800" "00000000") + handle


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="192.168.1.1")
    ap.add_argument("--port", type=int, default=41100)
    ap.add_argument("--seconds", type=float, default=20)
    a = ap.parse_args()
    opens = [bytes.fromhex(x) for x in (HERE / "eclr_session_open.hex").read_text().split()]
    register = bytes.fromhex((HERE / "eclr_watch_register.hex").read_text().strip())
    with socket.create_connection((a.host, a.port), timeout=5) as s:
        for f in opens:
            s.sendall(f)
            read_frame(s)
        s.sendall(register)
        reply = read_frame(s)
        handle = reply[16:18]
        print(f"registered, handle={handle.hex()}, reply={reply.hex()}")
        end, last = time.time() + a.seconds, None
        while time.time() < end:
            s.sendall(poll_frame(handle))
            r = read_frame(s)
            payload = r[16:]
            state = {n: [payload[o] for o in offs] for n, offs in SWITCH_OFFSETS.items()
                     if len(payload) > max(offs)}
            if state != last:
                print(f"{time.strftime('%H:%M:%S')} len={len(payload)} {state}")
                last = state
            time.sleep(0.1)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

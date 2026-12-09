#!/usr/bin/env python3
"""Lab probe for the MP2600iec runtime control channel (port 41100), clean-room.

Replays the session-open frames observed in our own capture (eclr_session_open.hex), then sends
ONE state command. Without --send it only prints what it would do. Frames are in
eclr-control-observed.md; every meaning there is a hypothesis until this tool confirms it.

    python eclr_probe.py --host 192.168.1.1 --cmd stop --send

Close MotionWorks first: two clients on the controller can interfere.
"""

from __future__ import annotations

import argparse
import socket
import struct
from pathlib import Path

HDR = bytes.fromhex("0100 0200 0000")  # version, request type, reserved
COMMANDS = {  # service 0600; observed order-matched in capture 3
    "cold": (6, b"\x01\x00"),
    "warm": (6, b"\x02\x00"),
    "hot": (6, b"\x03\x00"),
    "stop": (7, b""),
}


def frame(sub: int, payload: bytes) -> bytes:
    return HDR + struct.pack("<H", len(payload)) + struct.pack("<HH", 6, sub) + bytes(4) + payload


def read_frame(sock: socket.socket) -> bytes:
    head = _read_n(sock, 16)
    return head + _read_n(sock, struct.unpack_from("<H", head, 6)[0])


def _read_n(sock: socket.socket, n: int) -> bytes:
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("controller closed the connection")
        buf += chunk
    return buf


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="192.168.1.1")
    ap.add_argument("--port", type=int, default=41100)
    ap.add_argument("--cmd", choices=sorted(COMMANDS), required=True)
    ap.add_argument("--send", action="store_true", help="actually talk to the controller")
    a = ap.parse_args()
    sub, payload = COMMANDS[a.cmd]
    out = frame(sub, payload)
    print(f"command {a.cmd}: {out.hex()}")
    if not a.send:
        print("dry run (add --send to transmit)")
        return 0
    opens = [bytes.fromhex(x) for x in Path(__file__).with_name("eclr_session_open.hex").read_text().split()]
    with socket.create_connection((a.host, a.port), timeout=5) as s:
        for f in opens:
            s.sendall(f)
            read_frame(s)
        print("session open: ok")
        s.sendall(out)
        reply = read_frame(s)
        print(f"reply: {reply.hex()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Read-only probe: registers the watch list captured from MotionWorks, then polls its values.

Clean-room: uses only bytes observed in our own capture (eclr_session_open.hex,
eclr_watch_register.hex). Writes nothing to the controller's variables.

    python eclr_watch.py --host 192.168.1.1 --seconds 20
"""

from __future__ import annotations

import argparse
import socket
import time
from pathlib import Path

from eclr_probe import read_frame

HERE = Path(__file__).parent
# Recalibrated 9 Dec 2026 (capture rec_cal2, IOTest copy lines commented): the byte at these
# payload offsets is 0 -> 1 while that physical switch is on. Two entries move per switch.
SWITCH_OFFSETS = {
    "I-1 (DI_00)": (58, 110),
    "I-2 (DI_01)": (94, 106),
    "I-3 (DI_02)": (70, 134),
}
# Output entries, taken from capture 5 where the PLC copied DI_xx to DO_xx; verified by writing
# the outputs with eclr_write.py and reading them back (see eclr-control-observed.md).
OUTPUT_OFFSETS = {
    "O-1 (DO_00)": (78, 190),
    "O-2 (DO_01)": (50, 174),
    "O-3 (DO_02)": (26, 46),
}


def poll_frame(handle: bytes) -> bytes:
    return bytes.fromhex("01000200000002000300080000000000") + handle


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="192.168.1.1")
    ap.add_argument("--port", type=int, default=41100)
    ap.add_argument("--seconds", type=float, default=20)
    ap.add_argument(
        "--record", type=Path, help="save every poll reply (time, hex) to this json file"
    )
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
        t0, rec = time.time(), []
        while time.time() < end:
            s.sendall(poll_frame(handle))
            r = read_frame(s)
            payload = r[16:]
            rec.append({"t": round(time.time() - t0, 3), "hex": payload.hex()})
            state = {
                n: [payload[o] for o in offs]
                for n, offs in {**SWITCH_OFFSETS, **OUTPUT_OFFSETS}.items()
                if len(payload) > max(offs)
            }
            if state != last:
                print(f"{time.strftime('%H:%M:%S')} len={len(payload)} {state}")
                last = state
            time.sleep(0.1)
        if a.record:
            import json

            a.record.write_text(json.dumps(rec), encoding="utf-8")
            print(f"saved {len(rec)} polls to {a.record}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

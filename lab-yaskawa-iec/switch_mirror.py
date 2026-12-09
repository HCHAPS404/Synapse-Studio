#!/usr/bin/env python3
"""Mirror the physical switches I-1..I-3 onto the pilots O-1..O-3 from Python (no PLC program).

One session: register the watch list, then poll the switch values and write the pilots when a
switch changes. Reaction time is one poll (~0.1 s). Pilots are turned off on exit.

    python switch_mirror.py --seconds 90
"""

from __future__ import annotations

import argparse
import time
from pathlib import Path

from eclr_probe import read_frame
from eclr_watch import SWITCH_OFFSETS, poll_frame
from eclr_write import PILOTS, open_session, set_output

HERE = Path(__file__).parent
PAIRS = list(zip(SWITCH_OFFSETS.values(), PILOTS, strict=False))  # (offsets of switch k, pilot k)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="192.168.1.1")
    ap.add_argument("--seconds", type=float, default=60)
    a = ap.parse_args()
    register = bytes.fromhex((HERE / "eclr_watch_register.hex").read_text().strip())
    with open_session(a.host, 41100) as s:
        s.sendall(register)
        handle = read_frame(s)[16:18]
        state = [None] * len(PAIRS)
        end = time.time() + a.seconds
        try:
            while time.time() < end:
                s.sendall(poll_frame(handle))
                payload = read_frame(s)[16:]
                for k, (offs, pilot) in enumerate(PAIRS):
                    on = all(payload[o] == 1 for o in offs)
                    if on != state[k]:
                        set_output(s, pilot, on)
                        print(
                            f"{time.strftime('%H:%M:%S')} switch I-{k + 1} {'ON' if on else 'off'}"
                            f" -> {pilot}"
                        )
                        state[k] = on
                time.sleep(0.05)
        except KeyboardInterrupt:
            pass
        finally:
            for pilot in PILOTS:
                set_output(s, pilot, False)
    print("pilots off")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

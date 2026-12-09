#!/usr/bin/env python3
"""Pilot sequences driven from Python over the controller's own channel (no MotionWorks).

    python pilot_demo.py            # chase, blink, binary count, then off
Ctrl+C turns every pilot off. Needs the PLC in Run with no program driving MO1_DO_00..03.
"""

from __future__ import annotations

import time

from eclr_client import EclrClient


def chase(plc: EclrClient, laps: int = 3, dt: float = 0.3) -> None:
    for _ in range(laps):
        for i in range(4):
            plc.write_pilots([1 if j == i else 0 for j in range(4)])
            time.sleep(dt)


def blink(plc: EclrClient, times: int = 4, dt: float = 0.3) -> None:
    for _ in range(times):
        plc.write_pilots([1, 1, 1, 1])
        time.sleep(dt)
        plc.write_pilots([0, 0, 0, 0])
        time.sleep(dt)


def binary_count(plc: EclrClient, dt: float = 0.35) -> None:
    for n in range(16):
        plc.write_pilots([(n >> b) & 1 for b in range(4)])
        time.sleep(dt)


def main() -> int:
    with EclrClient("192.168.1.1") as plc:
        try:
            print("chase")
            chase(plc)
            print("blink")
            blink(plc)
            print("binary")
            binary_count(plc)
        except KeyboardInterrupt:
            print("interrupted")
    print("pilots off")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

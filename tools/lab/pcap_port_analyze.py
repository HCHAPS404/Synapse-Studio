#!/usr/bin/env python3
"""Byte-level summary of one TCP port in a Wireshark capture (.pcap / .pcapng).

Clean-room tool: it reads a capture YOU made of traffic between your own PC and your own
controller and reports only observable structure (directions, lengths, constant header bytes,
length-field candidates, time phases). It never decodes by a vendor spec and uses only the
Python standard library. Write the client from the byte-spec you derive from its output.

    python pcap_port_analyze.py capture.pcapng --port 20547 --gap 2.0 --json out.json

Capture tip: make ONE action per phase and pause >= --gap seconds between them
(e.g. connect, wait, Stop, wait, Start, wait, Download), then note the order.
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

ETH, NULL, RAW, SLL = 1, 0, 101, 113


@dataclass
class Segment:
    t: float
    direction: str  # "c2s" (towards the port) or "s2c"
    seq: int
    payload: bytes
    flags: int = 0


def _read_pcapng(data: bytes):
    off, links = 0, []
    while off + 12 <= len(data):
        btype, blen = struct.unpack_from("<II", data, off)
        if blen < 12 or off + blen > len(data):
            break
        body = data[off + 8 : off + blen - 4]
        if btype == 0x0A0D0D0A:
            pass
        elif btype == 1:  # interface description
            link = struct.unpack_from("<H", body, 0)[0]
            tsres = 1e-6
            opts = body[8:]
            while len(opts) >= 4:
                code, ln = struct.unpack_from("<HH", opts, 0)
                if code == 0:
                    break
                if code == 9 and ln >= 1:  # if_tsresol
                    v = opts[4]
                    tsres = 2.0 ** -(v & 0x7F) if v & 0x80 else 10.0**-v
                opts = opts[4 + ((ln + 3) & ~3) :]
            links.append((link, tsres))
        elif btype == 6:  # enhanced packet
            iface, th, tl, cap, _ = struct.unpack_from("<IIIII", body, 0)
            link, res = links[iface] if iface < len(links) else (ETH, 1e-6)
            yield link, ((th << 32) | tl) * res, body[20 : 20 + cap]
        off += blen


def _read_pcap(data: bytes):
    magic = data[:4]
    endian = "<" if magic in (b"\xd4\xc3\xb2\xa1", b"\x4d\x3c\xb2\xa1") else ">"
    nano = magic in (b"\x4d\x3c\xb2\xa1", b"\xa1\xb2\x3c\x4d")
    link = struct.unpack_from(endian + "I", data, 20)[0]
    off = 24
    while off + 16 <= len(data):
        s, us, cap, _ = struct.unpack_from(endian + "IIII", data, off)
        off += 16
        yield link, s + us / (1e9 if nano else 1e6), data[off : off + cap]
        off += cap


def read_capture(path: Path):
    data = path.read_bytes()
    if data[:4] == b"\x0a\x0d\x0d\x0a":
        yield from _read_pcapng(data)
    elif data[:4] in (
        b"\xd4\xc3\xb2\xa1",
        b"\xa1\xb2\xc3\xd4",
        b"\x4d\x3c\xb2\xa1",
        b"\xa1\xb2\x3c\x4d",
    ):
        yield from _read_pcap(data)
    else:
        raise ValueError("not a pcap/pcapng file")


def _ip_payload(link: int, frame: bytes) -> bytes | None:
    if link == ETH:
        if len(frame) < 14:
            return None
        et, off = struct.unpack_from(">H", frame, 12)[0], 14
        while et in (0x8100, 0x88A8) and len(frame) >= off + 4:  # VLAN
            et, off = struct.unpack_from(">H", frame, off + 2)[0], off + 4
        return frame[off:] if et == 0x0800 else None
    if link == NULL:
        return frame[4:]
    if link == RAW:
        return frame
    if link == SLL:
        return frame[16:] if len(frame) > 16 else None
    return None


def tcp_segments(path: Path, port: int) -> list[Segment]:
    out: list[Segment] = []
    t0: float | None = None
    for link, ts, frame in read_capture(path):
        ip = _ip_payload(link, frame)
        if not ip or len(ip) < 20 or ip[0] >> 4 != 4 or ip[9] != 6:
            continue
        ihl = (ip[0] & 15) * 4
        total = struct.unpack_from(">H", ip, 2)[0]
        tcp = ip[ihl : total or len(ip)]
        if len(tcp) < 20:
            continue
        sp, dp, seq = struct.unpack_from(">HHI", tcp, 0)
        if port not in (sp, dp):
            continue
        doff = (tcp[12] >> 4) * 4
        payload = tcp[doff:]
        flags = tcp[13]
        if t0 is None:
            t0 = ts
        if payload or flags & 0x07:  # data, SYN, FIN, RST
            out.append(Segment(ts - t0, "c2s" if dp == port else "s2c", seq, payload, flags))
    return out


def drop_retransmits(segs: list[Segment]) -> list[Segment]:
    seen: set[tuple[str, int, int]] = set()
    kept = []
    for s in segs:
        key = (s.direction, s.seq, len(s.payload))
        if s.payload and key in seen:
            continue
        seen.add(key)
        kept.append(s)
    return kept


def phases(segs: list[Segment], gap: float) -> list[list[Segment]]:
    groups: list[list[Segment]] = []
    for s in segs:
        if groups and s.t - groups[-1][-1].t <= gap:
            groups[-1].append(s)
        else:
            groups.append([s])
    return groups


def length_field_candidates(payloads: list[bytes]) -> list[dict]:
    """Offsets where an integer equals len(payload) - k for most payloads."""
    pls = [p for p in payloads if len(p) >= 8]
    if len(pls) < 3:
        return []
    found = []
    for size, fmt_ in ((1, "B"), (2, "H"), (4, "I")):
        for endian, name in (("<", "le"), (">", "be")):
            if size == 1 and endian == ">":
                continue
            for off in range(0, 16 - size + 1):
                for k in range(0, 17):
                    hits = 0
                    for p in pls:
                        if len(p) >= off + size:
                            v = struct.unpack_from(endian + fmt_, p, off)[0]
                            hits += v == len(p) - k
                    if hits / len(pls) >= 0.9:
                        found.append(
                            {
                                "offset": off,
                                "size": size,
                                "endian": name,
                                "len_minus": k,
                                "match": f"{hits}/{len(pls)}",
                            }
                        )
    return found


def constant_prefix(payloads: list[bytes]) -> bytes:
    if not payloads:
        return b""
    first, n = payloads[0], min(map(len, payloads))
    i = 0
    while i < n and all(p[i] == first[i] for p in payloads):
        i += 1
    return first[:i]


def analyze(segs: list[Segment], gap: float) -> dict:
    data = [s for s in segs if s.payload]
    result: dict = {
        "segments": len(segs),
        "data_segments": len(data),
        "phases": [],
        "by_direction": {},
    }
    for d in ("c2s", "s2c"):
        pls = [s.payload for s in data if s.direction == d]
        sig = Counter(p[:8].hex() for p in pls)
        result["by_direction"][d] = {
            "count": len(pls),
            "lengths": dict(Counter(len(p) for p in pls).most_common(12)),
            "common_prefix_hex": constant_prefix(pls).hex(),
            "top_first8_hex": sig.most_common(8),
            "length_field_candidates": length_field_candidates(pls),
        }
    for i, g in enumerate(phases(data, gap)):
        result["phases"].append(
            {
                "phase": i + 1,
                "start_s": round(g[0].t, 3),
                "messages": [
                    {
                        "t": round(s.t, 3),
                        "dir": s.direction,
                        "len": len(s.payload),
                        "hex": s.payload.hex(),
                    }
                    for s in g
                ],
            }
        )
    return result


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("capture", type=Path)
    ap.add_argument("--port", type=int, default=20547)
    ap.add_argument(
        "--gap", type=float, default=2.0, help="seconds of silence that start a new phase"
    )
    ap.add_argument("--json", type=Path, help="also write the full result here")
    a = ap.parse_args(argv)
    segs = drop_retransmits(tcp_segments(a.capture, a.port))
    if not segs:
        print(
            f"no TCP traffic on port {a.port} (check the capture filter and port)", file=sys.stderr
        )
        return 1
    res = analyze(segs, a.gap)
    print(f"port {a.port}: {res['data_segments']} data segments, {len(res['phases'])} phase(s)")
    for d, info in res["by_direction"].items():
        print(f"\n[{d}] {info['count']} msgs  lengths={info['lengths']}")
        print(f"  constant prefix: {info['common_prefix_hex'] or '-'}")
        print(f"  top first-8 bytes: {info['top_first8_hex']}")
        print(f"  length-field candidates: {info['length_field_candidates'] or 'none'}")
    for ph in res["phases"]:
        print(f"\n== phase {ph['phase']} @ {ph['start_s']}s ({len(ph['messages'])} msgs) ==")
        for m in ph["messages"]:
            h = m["hex"]
            print(
                f"  {m['t']:8.3f} {m['dir']} {m['len']:5d}  {h[:96]}{'...' if len(h) > 96 else ''}"
            )
    if a.json:
        a.json.write_text(json.dumps(res, indent=2), encoding="utf-8")
        print(f"\nfull result: {a.json}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Self-test: builds a synthetic pcapng (no vendor bytes) and checks the analyzer."""

import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import pcap_port_analyze as pa  # noqa: E402


def _frame(sport: int, dport: int, seq: int, payload: bytes) -> bytes:
    tcp = struct.pack(">HHIIBBHHH", sport, dport, seq, 0, 5 << 4, 0x18, 8192, 0, 0) + payload
    ip = (
        struct.pack(
            ">BBHHHBBH4s4s",
            0x45,
            0,
            20 + len(tcp),
            0,
            0,
            64,
            6,
            0,
            bytes([10, 0, 0, 1]),
            bytes([10, 0, 0, 2]),
        )
        + tcp
    )
    return b"\0" * 12 + b"\x08\x00" + ip


def _block(btype: int, body: bytes) -> bytes:
    body += b"\0" * (-len(body) % 4)
    n = 12 + len(body)
    return struct.pack("<II", btype, n) + body + struct.pack("<I", n)


def _pcapng(packets) -> bytes:
    out = _block(0x0A0D0D0A, struct.pack("<IHHq", 0x1A2B3C4D, 1, 0, -1))
    out += _block(1, struct.pack("<HHI", 1, 0, 0))
    for t, frame in packets:
        us = int(t * 1e6)
        body = struct.pack("<IIIII", 0, us >> 32, us & 0xFFFFFFFF, len(frame), len(frame)) + frame
        out += _block(6, body)
    return out


def test_analyzer(tmp_path):
    pk = []
    for i in range(5):  # fake framing: 2 magic bytes, u16le length, body
        body = bytes([i]) * (4 + i)
        msg = b"\xaa\x55" + struct.pack("<H", len(body) + 4) + body
        pk.append((1.0 + i * 0.1, _frame(40000, 20547, 100 + i * 50, msg)))
    pk.append((1.0, _frame(40000, 20547, 100, b"\xaa\x55\x08\x00\0\0\0\0")))  # retransmit-like dup
    pk.append((9.0, _frame(20547, 40000, 7, b"\xbb\x66reply")))
    pk.append((9.5, _frame(40000, 1234, 1, b"other port")))
    f = tmp_path / "c.pcapng"
    f.write_bytes(_pcapng(sorted(pk)))
    segs = pa.drop_retransmits(pa.tcp_segments(f, 20547))
    res = pa.analyze(segs, 2.0)
    assert len(res["phases"]) == 2
    c2s = res["by_direction"]["c2s"]
    assert c2s["common_prefix_hex"].startswith("aa55")
    assert any(
        c["offset"] == 2 and c["size"] == 2 and c["endian"] == "le"
        for c in c2s["length_field_candidates"]
    )
    assert res["by_direction"]["s2c"]["count"] == 1

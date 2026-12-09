#!/usr/bin/env python3
"""Turn the located variables of a PLCopen XML (TC6 2.01) program into VAR_EXTERNAL.

The MP2600iec eCLR rejects direct addresses in programs, so every variable that carries an
`address` becomes an `externalVars` entry (the name must already exist in Global_Variables).
Lab stop-gap until the emitter has an "externals" option.

    python plcopen_externals.py in.xml out.xml
"""

from __future__ import annotations

import sys
import xml.etree.ElementTree as ET

NS = "http://www.plcopen.org/xml/tc6_0201"
ET.register_namespace("", NS)
ET.register_namespace("xhtml", "http://www.w3.org/1999/xhtml")


def convert(src: str, dst: str) -> int:
    tree = ET.parse(src)  # noqa: S314 - our own emitter output on the lab bench, not untrusted input
    moved = 0
    for iface in tree.getroot().iter(f"{{{NS}}}interface"):
        local = iface.find(f"{{{NS}}}localVars")
        if local is None:
            continue
        ext = ET.Element(f"{{{NS}}}externalVars")
        for var in list(local):
            if "address" in var.attrib:
                del var.attrib["address"]
                local.remove(var)
                ext.append(var)
                moved += 1
        if len(ext):
            iface.insert(list(iface).index(local), ext)
    tree.write(dst, encoding="utf-8", xml_declaration=True)
    return moved


if __name__ == "__main__":
    n = convert(sys.argv[1], sys.argv[2])
    print(f"{n} variables moved to externalVars -> {sys.argv[2]}")

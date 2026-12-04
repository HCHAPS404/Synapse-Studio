// Tests of the system model (spec .kiro/specs/projects-and-system/, P-R6).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { linkLine, parseLink, parseLinks, ports, setLinks, type Link } from "@/lib/system";

const ident = fc.stringMatching(/^[a-z][a-z0-9_]{0,6}$/);
const duration = fc.tuple(fc.integer({ min: 1, max: 999 }), fc.constantFrom("ms", "us", "s")).map(([n, u]) => `${n} ${u}`);
const link: fc.Arbitrary<Link> = fc.record({
  from: fc.record({ device: ident, port: ident }),
  to: fc.record({ device: ident, port: ident }),
  medium: fc.constantFrom("modbus_tcp", "s7", "zero_hop"),
  every: fc.option(duration, { nil: null }),
  within: fc.option(duration, { nil: null }),
});

const CELL = [
  "## The system.",
  "cell line",
  "  device uno: arduino_uno_r3 @ usb",
  "  device plc: generic_s7_1200 @ ip(192.168.0.10)",
  "  link uno.led -> plc.start via modbus_tcp every 20 ms within 50 ms",
  "  tag line_speed: f32 mm/s @ plc.%MD20, uno.speed",
  "",
].join("\n");

describe("links", () => {
  it("the diagram's link line is the cell syntax (P-R6 acceptance)", () => {
    const l = parseLink("  link uno.ready -> plc.start via modbus_tcp every 20 ms within 50 ms");
    expect(l).toEqual({
      from: { device: "uno", port: "ready" },
      to: { device: "plc", port: "start" },
      medium: "modbus_tcp",
      every: "20 ms",
      within: "50 ms",
    });
    expect(linkLine(l as Link)).toBe("  link uno.ready -> plc.start via modbus_tcp every 20 ms within 50 ms");
  });

  it("a medium with arguments is read", () => {
    expect(parseLink("  link fpga.bottle -> plc.sensor via zero_hop(gpio, opto_24v) within 15 ms")?.medium).toBe("zero_hop");
  });

  it("print then parse gives the same link", () => {
    fc.assert(
      fc.property(link, (l) => {
        expect(parseLink(linkLine(l))).toEqual(l);
      }),
    );
  });

  it("setting links keeps every other line in order", () => {
    fc.assert(
      fc.property(fc.array(link, { maxLength: 5 }), (links) => {
        const out = setLinks(CELL, links);
        expect(parseLinks(out)).toEqual(links);
        const others = (s: string) => s.split("\n").filter((x) => !/^\s*link\s/.test(x));
        expect(others(out)).toEqual(others(CELL));
      }),
    );
  });
});

describe("ports", () => {
  it("reads io lines, PLC sections and circuit ports", () => {
    expect(ports("module u for mcu on x\nio led: gpio.output @ D13\nio btn: gpio.input @ D2\nio t: adc(resolution: 10) @ A0\n")).toEqual([
      { name: "led", direction: "out" },
      { name: "btn", direction: "in" },
      { name: "t", direction: "in" },
    ]);
    expect(ports("module p for plc\nscan 10 ms\ninputs:\n  start: bool @ %I0.0\n\noutputs:\n  motor: bool @ %Q0.0\n\nrung r:\n  motor = start\n")).toEqual([
      { name: "start", direction: "in" },
      { name: "motor", direction: "out" },
    ]);
    expect(ports("module f for hdl\ncircuit c(count: out bit<8>, en: in bit) on sys:\n")).toEqual([
      { name: "count", direction: "out" },
      { name: "en", direction: "in" },
    ]);
  });
});

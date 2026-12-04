import { describe, expect, it } from "vitest";
import { isPlc, parsePlc } from "@/lib/plc";

const SRC = [
  "## Start/stop latch on a PLC (IEC 61131-3 scan).",
  "module plc for plc",
  "scan 10 ms",
  "inputs:",
  "  start: bool @ %I0.0",
  "  stop: bool  @ %I0.1",
  "",
  "outputs:",
  "  motor: bool @ %Q0.0",
  "",
  "rung run_motor:",
  "  motor = (start or motor) and not stop",
  "",
  "safety:",
  "  safe_state:",
  "    motor = false",
  "",
].join("\n");

describe("PLC I/O table", () => {
  it("reads scan time, inputs, outputs and rungs", () => {
    expect(isPlc(SRC)).toBe(true);
    expect(isPlc("module m for mcu on x\n")).toBe(false);
    const p = parsePlc(SRC);
    expect(p.scan).toBe("10 ms");
    expect(p.io).toEqual([
      { name: "start", type: "bool", address: "%I0.0", direction: "in" },
      { name: "stop", type: "bool", address: "%I0.1", direction: "in" },
      { name: "motor", type: "bool", address: "%Q0.0", direction: "out" },
    ]);
    expect(p.rungs).toEqual([{ name: "run_motor", lines: ["motor = (start or motor) and not stop"] }]);
  });
});

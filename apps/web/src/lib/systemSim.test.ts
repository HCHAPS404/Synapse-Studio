// Tests of our system simulator (spec .kiro/specs/projects-and-system/, P-R8 interim).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { TraceEvent } from "@/compiler/client";
import type { Project } from "@/lib/projects";
import { arrival, durationNs, order, simulateSystem, type Runner } from "@/lib/systemSim";
import type { Link } from "@/lib/system";

const link = (from: string, to: string): Link => ({
  from: { device: from, port: "o" },
  to: { device: to, port: "i" },
  medium: "modbus_tcp",
  every: null,
  within: null,
});

describe("link timing", () => {
  it("arrives at the next period tick, never early and at most one period late", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e12 }), fc.integer({ min: 1, max: 1e9 }), (t, every) => {
        const a = arrival(t, every);
        expect(a).toBeGreaterThan(t);
        expect(a - t).toBeLessThanOrEqual(every);
        expect(a % every).toBe(0);
      }),
    );
  });

  it("without a period it arrives at once", () => {
    expect(arrival(123, null)).toBe(123);
    expect(durationNs("20 ms")).toBe(20_000_000);
    expect(durationNs("1.5 s")).toBe(1_500_000_000);
    expect(durationNs("soon")).toBeNull();
  });
});

describe("order", () => {
  it("every link goes forward in a chain, whatever the device order", () => {
    fc.assert(
      fc.property(fc.shuffledSubarray(["a", "b", "c", "d"], { minLength: 4, maxLength: 4 }), (devices) => {
        const links = [link("a", "b"), link("b", "c"), link("c", "d")];
        const { order: seq, loops } = order(devices, links);
        expect(loops).toEqual([]);
        for (const l of links) expect(seq.indexOf(l.from.device)).toBeLessThan(seq.indexOf(l.to.device));
      }),
    );
  });

  it("devices in a loop are reported", () => {
    const { loops } = order(["a", "b", "c"], [link("a", "b"), link("b", "a"), link("b", "c")]);
    expect(loops.sort()).toEqual(["a", "b", "c"]);
  });
});

describe("simulateSystem", () => {
  const project: Project = {
    id: "p",
    name: "line",
    created: 0,
    updated: 0,
    devices: [
      { id: "plc", kind: "plc", type: "generic_s7_1200" },
      { id: "uno", kind: "mcu", type: "arduino_uno_r3" },
    ],
    folders: [],
    files: {
      "sources/neuron.toml": "[package]\n",
      "uno/uno.neuron": "uno",
      "plc/plc.neuron": "plc",
      "sources/system.neuron": "cell line\n  link uno.led -> plc.start via modbus_tcp every 20 ms within 10 ms\n",
    },
  };

  it("delivers the outputs of one device as scenario inputs of the next", async () => {
    const scenarios: Record<string, string> = {};
    const run: Runner = async (files, _end, scenario) => {
      const name = Object.keys(files).find((f) => f.endsWith(".neuron")) ?? "";
      scenarios[name] = scenario;
      const events: TraceEvent[] =
        name === "uno/uno.neuron"
          ? [
              { t_ns: 0, kind: "OUT", name: "led", value: "true" },
              { t_ns: 500_000_000, kind: "OUT", name: "led", value: "false" },
            ]
          : [];
      return { ok: true, events };
    };
    const r = await simulateSystem(project, 1_000_000_000, run);
    expect(scenarios["plc/plc.neuron"]).toBe("at 20000000 ns: start = true\nat 520000000 ns: start = false");
    expect(r.deliveries.map((d) => d.arrivesNs)).toEqual([20_000_000, 520_000_000]);
    // 20 ms of latency against a 10 ms budget.
    expect(r.overBudget).toEqual([{ link: 0, worstNs: 20_000_000, budgetNs: 10_000_000 }]);
    expect(r.loops).toEqual([]);
  });

  it("a failing device is reported and the others still run", async () => {
    const run: Runner = async (files) =>
      files["uno/uno.neuron"] ? { ok: false, message: "syntax error" } : { ok: true, events: [] };
    const r = await simulateSystem(project, 1e9, run);
    expect(r.errors).toEqual([{ device: "uno", message: "syntax error" }]);
    expect(r.events.plc).toEqual([]);
  });
});

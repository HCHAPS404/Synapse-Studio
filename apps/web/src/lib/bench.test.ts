// The 3D lab bench data (lab-bench B-R4, B-R7).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { plcBenchPorts, plcBenchSource } from "./plcBench";
import { FOOTPRINT, SENSORS, TABLE, benchText, moveItem, panelId, parseBench, partRole, placeAll, portNodes, withPanelInputs, type SensorKind } from "./bench";

const kinds: SensorKind[] = ["temp", "light", "distance"];

describe("sensors", () => {
  it("25 °C reads 51 on a 10-bit ADC at 10 mV/°C", () => {
    expect(SENSORS.temp.toCode(25)).toBe(51);
    expect(SENSORS.temp.toCode(-10)).toBe(0);
  });

  it("codes stay in 0..1023, grow with the environment, and read back within one step", () => {
    for (const k of kinds) {
      const s = SENSORS[k];
      fc.assert(
        fc.property(fc.double({ min: s.min, max: s.max, noNaN: true }), fc.double({ min: s.min, max: s.max, noNaN: true }), (a, b) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          expect(s.toCode(lo)).toBeLessThanOrEqual(s.toCode(hi));
          const c = s.toCode(a);
          expect(c).toBeGreaterThanOrEqual(0);
          expect(c).toBeLessThanOrEqual(1023);
          if (a >= 0) expect(Math.abs(s.fromCode(c) - a)).toBeLessThanOrEqual(s.fromCode(1) + 1e-9);
        }),
      );
    }
  });
});

describe("bench layout", () => {
  it("gives every device and part a spot on the table where footprints do not overlap", () => {
    // Up to two big devices (a PLC bench, a robot arm), boards and parts.
    const big = fc.tuple(fc.double({ min: 0.05, max: 0.23, noNaN: true }), fc.double({ min: 0.05, max: 0.23, noNaN: true }));
    fc.assert(
      fc.property(fc.array(big, { maxLength: 2 }), fc.integer({ min: 0, max: 6 }), fc.integer({ min: 0, max: 20 }), (bigs, nd, np) => {
        const sizes = new Map<string, [number, number]>(bigs.map((h, i) => [`b${i}`, h]));
        const devices = [...sizes.keys(), ...Array.from({ length: nd }, (_, i) => `d${i}`)];
        const parts = Array.from({ length: np }, (_, i) => `p${i}`);
        const all = placeAll({ version: 1, items: {} }, devices, parts, (id) => sizes.get(id));
        const ids = [...devices, ...parts];
        const half = (id: string): [number, number] =>
          sizes.get(id) ?? (id.startsWith("d") ? [FOOTPRINT.device, FOOTPRINT.device] : [FOOTPRINT.part, FOOTPRINT.part]);
        for (const id of ids) {
          const it = all[id];
          expect(it).toBeDefined();
          expect(Math.abs(it?.x ?? 99) + half(id)[0]).toBeLessThanOrEqual(TABLE.w / 2);
          expect(Math.abs(it?.z ?? 99) + half(id)[1]).toBeLessThanOrEqual(TABLE.d / 2);
        }
        for (const a of ids)
          for (const b of ids) {
            if (a >= b) continue;
            const [p, q] = [all[a], all[b]];
            const apart =
              Math.abs((p?.x ?? 0) - (q?.x ?? 0)) >= half(a)[0] + half(b)[0] - 1e-9 || Math.abs((p?.z ?? 0) - (q?.z ?? 0)) >= half(a)[1] + half(b)[1] - 1e-9;
            expect(apart).toBe(true);
          }
      }),
    );
  });

  it("fits the real SCARA arm and PLC bench with boards and parts, apart", () => {
    // Footprints measured from the models (public/models/devices.json).
    const sizes = new Map<string, [number, number]>([
      ["plc", [0.496 / 2, 0.483 / 2]],
      ["robot", [0.858 / 2, 0.14 / 2]],
    ]);
    const devices = ["plc", "robot", "uno", "mega", "pico"];
    const parts = Array.from({ length: 10 }, (_, i) => `p${i}`);
    const all = placeAll({ version: 1, items: {} }, devices, parts, (id) => sizes.get(id));
    const half = (id: string): [number, number] => sizes.get(id) ?? (parts.includes(id) ? [FOOTPRINT.part, FOOTPRINT.part] : [FOOTPRINT.device, FOOTPRINT.device]);
    const ids = [...devices, ...parts];
    for (const a of ids) {
      const p = all[a];
      expect(Math.abs(p?.x ?? 99) + half(a)[0]).toBeLessThanOrEqual(TABLE.w / 2);
      expect(Math.abs(p?.z ?? 99) + half(a)[1]).toBeLessThanOrEqual(TABLE.d / 2);
      for (const b of ids) {
        if (a >= b) continue;
        const q = all[b];
        const apart = Math.abs((p?.x ?? 0) - (q?.x ?? 0)) >= half(a)[0] + half(b)[0] || Math.abs((p?.z ?? 0) - (q?.z ?? 0)) >= half(a)[1] + half(b)[1];
        expect(apart).toBe(true);
      }
    }
  });

  it("puts PLC inputs on the switch of their address and outputs on their lamp", () => {
    const model = { inputs: ["sw_I1", "sw_I2", "sw_I3", "sw_I9"], outputs: ["pilot_O1", "pilot_O2"], plug: "terminals" };
    const src = ["inputs:", "  start: bool @ %I0.1", "  stop: bool", "outputs:", "  motor: bool @ %QX0.0", "  lamp: bool @ %Q0.0", ""].join("\n");
    const nodes = portNodes(
      [
        { name: "start", direction: "in" },
        { name: "stop", direction: "in" },
        { name: "motor", direction: "out" },
        { name: "lamp", direction: "out" },
        { name: "data", direction: "inout" },
      ],
      src,
      model,
    );
    expect(nodes).toEqual({ start: "sw_I2", stop: "sw_I1", motor: "pilot_O1", lamp: "pilot_O2", data: "terminals" });
  });

  it("puts every port of the PLC bench program on its own switch, button or lamp", () => {
    const model = {
      inputs: [...Array.from({ length: 15 }, (_, i) => `sw_I${i + 1}`), "btn_on", "btn_off"],
      outputs: Array.from({ length: 11 }, (_, i) => `pilot_O${i + 1}`),
      plug: "aux_terminals",
    };
    const { inputs, outputs } = plcBenchPorts();
    const ports = [...inputs.map(([name]) => ({ name, direction: "in" })), ...outputs.map(([name]) => ({ name, direction: "out" }))];
    const nodes = portNodes(ports, plcBenchSource("plc"), model);
    // The first switch is I1 at %I0.0, ON and OFF follow the 15 switches, lamp N is %Q at position N - 1.
    expect(nodes.i1).toBe("sw_I1");
    expect(nodes.i15).toBe("sw_I15");
    expect(nodes.btn_on).toBe("btn_on");
    expect(nodes.btn_off).toBe("btn_off");
    expect(nodes.o1).toBe("pilot_O1");
    expect(nodes.o11).toBe("pilot_O11");
    expect(new Set(Object.values(nodes)).size).toBe(ports.length);
    expect(Object.values(nodes)).not.toContain("aux_terminals");
  });
  it("adds panel switch actions to the scenario of their device, in time order", () => {
    const base = { plc: ["at 5 ns: start = true"] };
    const out = withPanelInputs(base, [
      { t_ns: 9, part: panelId("plc", "stop"), value: "true" },
      { t_ns: 1, part: panelId("plc", "stop"), value: "false" },
      { t_ns: 3, part: "button", value: "true" },
    ]);
    expect(out).toEqual({ plc: ["at 1 ns: stop = false", "at 5 ns: start = true", "at 9 ns: stop = true"] });
  });

  it("keeps items on the table and survives a save and load", () => {
    fc.assert(
      fc.property(fc.double({ min: -5, max: 5, noNaN: true }), fc.double({ min: -5, max: 5, noNaN: true }), fc.integer({ min: -720, max: 720 }), (x, z, rot) => {
        const b = moveItem({ version: 1, items: {} }, "led", { x, z, rot });
        const it = b.items.led;
        expect(Math.abs(it?.x ?? 99)).toBeLessThan(TABLE.w / 2);
        expect(it?.rot).toBeGreaterThanOrEqual(0);
        expect(it?.rot).toBeLessThan(360);
        const again = parseBench(benchText(b)).items.led;
        expect(Math.abs((again?.x ?? 0) - (it?.x ?? 0))).toBeLessThanOrEqual(0.0005);
      }),
    );
  });

  it("maps parts to the pin role the program needs", () => {
    expect(partRole("button")).toBe("input_pullup");
    expect(partRole("temp")).toBe("analog");
    expect(partRole("led")).toBe("output");
  });
});

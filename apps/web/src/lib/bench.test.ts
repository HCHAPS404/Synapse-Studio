// The 3D lab bench data (lab-bench B-R4, B-R7).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FOOTPRINT, SENSORS, TABLE, benchText, moveItem, parseBench, partRole, placeAll, type SensorKind } from "./bench";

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
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 8 }), fc.integer({ min: 0, max: 24 }), (nd, np) => {
        const devices = Array.from({ length: nd }, (_, i) => `d${i}`);
        const parts = Array.from({ length: np }, (_, i) => `p${i}`);
        const all = placeAll({ version: 1, items: {} }, devices, parts);
        const ids = [...devices, ...parts];
        const half = (id: string) => (id.startsWith("d") ? FOOTPRINT.device : FOOTPRINT.part);
        for (const id of ids) {
          const it = all[id];
          expect(it).toBeDefined();
          expect(Math.abs(it?.x ?? 99) + half(id)).toBeLessThanOrEqual(TABLE.w / 2);
          expect(Math.abs(it?.z ?? 99) + half(id)).toBeLessThanOrEqual(TABLE.d / 2);
        }
        for (const a of ids)
          for (const b of ids) {
            if (a >= b) continue;
            const [p, q] = [all[a], all[b]];
            const gap = half(a) + half(b) - 1e-9;
            expect(Math.abs((p?.x ?? 0) - (q?.x ?? 0)) >= gap || Math.abs((p?.z ?? 0) - (q?.z ?? 0)) >= gap).toBe(true);
          }
      }),
    );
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

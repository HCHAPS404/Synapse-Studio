// Tests of the output -> chip pin -> LED logic used by the 3D board models.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { diagramPins, onChipPins } from "@/lib/models";
import { outputPins } from "@/lib/program";
import { conflicts } from "@/lib/targets";

const pins = [
  { label: "D13", chipPin: "PB5", functions: ["gpio"] },
  { label: "D2", chipPin: "PD2", functions: ["gpio"] },
];

describe("outputs on the board", () => {
  it("maps digital outputs to chip pins", () => {
    const src = "module m for mcu on arduino_uno_r3\nio led: gpio.output @ D13\nio pump: gpio.output @ D2\nio btn: gpio.input @ D3\n";
    expect(outputPins(src, pins)).toEqual({ led: "PB5", pump: "PD2" });
  });

  it("a chip pin is on exactly when its last change at or before t was true", () => {
    const change = fc.record({ t_ns: fc.integer({ min: 0, max: 1000 }), on: fc.boolean() });
    fc.assert(
      fc.property(fc.array(change, { maxLength: 20 }), fc.integer({ min: 0, max: 1000 }), (changes, t) => {
        const events = [...changes]
          .sort((a, b) => a.t_ns - b.t_ns)
          .map((c) => ({ t_ns: c.t_ns, kind: "OUT", name: "led", value: String(c.on) }));
        const last = events.filter((e) => e.t_ns <= t).at(-1);
        expect(onChipPins(events, { led: "PB5" }, t).has("PB5")).toBe(last?.value === "true");
      }),
    );
  });

  it("outputs that are not mapped are ignored", () => {
    const events = [{ t_ns: 0, kind: "OUT", name: "other", value: "true" }];
    expect(onChipPins(events, { led: "PB5" }, 10).size).toBe(0);
  });
});

describe("pinout diagram pins", () => {
  const pin = (id: string, label: string, chipPin: string | null, functions: string[], aliasOf?: string) => ({
    id,
    label,
    kind: "gpio",
    chipPin,
    functions,
    node: `pin_${id}`,
    aliasOf,
  });
  const pinout = {
    format: "synapse-pinout" as const,
    board: "b",
    title: "B",
    size_mm: [1, 1, 1] as [number, number, number],
    leds: [],
    pins: [
      pin("A4", "A4", "PC4", ["gpio", "i2c.sda"]),
      pin("SDA", "SDA", "PC4", ["i2c.sda"], "A4"),
      pin("GND_1", "GND", null, []),
      pin("GND_2", "GND", null, []),
    ],
  };

  it("keys are labels, or ids when a label repeats", () => {
    expect(diagramPins(pinout).map((p) => p.key)).toEqual(["A4", "SDA", "GND_1", "GND_2"]);
  });

  it("keys are unique for any labels", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom("GND", "5V", "D1", "D2"), { maxLength: 12 }), (labels) => {
        const pins = labels.map((l, i) => pin(`p${i}`, l, null, []));
        const keys = diagramPins({ ...pinout, pins }).map((p) => p.key);
        expect(new Set(keys).size).toBe(keys.length);
      }),
    );
  });

  it("a header alias of an assigned chip pin is a conflict, even as plain GPIO", () => {
    const chip = new Map(diagramPins(pinout).map((p) => [p.key, p.chipPin]));
    expect([...conflicts({ A4: "gpio", SDA: "i2c.sda" }, (k) => chip.get(k))].sort()).toEqual(["A4", "SDA"]);
    expect(conflicts({ A4: "gpio" }, (k) => chip.get(k)).size).toBe(0);
  });
});

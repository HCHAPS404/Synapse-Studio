// Lab hints of scene signals (engine spec M-R17).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatValue, sceneSignals } from "./sceneUi";

const bench = readFileSync(new URL("../../../../scenes/sensor_bench.scene.json", import.meta.url), "utf8");

describe("sceneSignals", () => {
  it("reads inputs and readings of the sensor bench", () => {
    const specs = sceneSignals(bench);
    const inputs = specs.filter((s) => s.ui?.input).map((s) => s.name);
    expect(inputs).toEqual(["heater_power", "belt_motor", "gate", "release", "motor_volts", "servo_cmd", "pot_volts"]);
    expect(specs.find((s) => s.name === "distance_um")?.ui).toMatchObject({ unit: "mm", scale: 0.001, input: false });
  });

  it("is empty for broken text and skips bad entries", () => {
    expect(sceneSignals("{")).toEqual([]);
    expect(sceneSignals('{"signals":[{"name":1},{"name":"x","kind":"bool"}]}')).toEqual([{ name: "x", kind: "bool", ui: undefined }]);
  });
});

describe("formatValue", () => {
  it("scales, rounds and adds the unit", () => {
    expect(formatValue(0.35, { unit: "%", scale: 100, step: 0.05 })).toBe("35 %");
    expect(formatValue(123_456, { unit: "mm", scale: 0.001 })).toBe("123 mm");
    expect(formatValue(2.5, { unit: "V", step: 0.05 })).toBe("2.50 V");
    expect(formatValue(41.237, { unit: "°C" })).toBe("41.2 °C");
    expect(formatValue(true)).toBe("1");
    expect(formatValue(null)).toBe("?");
  });
});

// Tests of the lab components (spec .kiro/specs/projects-and-system/, P-R11).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addPart,
  addWire,
  parseParts,
  partsText,
  partValueAt,
  press,
  removePart,
  scenarios,
  type PartsFile,
} from "@/lib/parts";

const empty: PartsFile = { version: 1, parts: [], wires: [] };

describe("parts file", () => {
  it("round trips and tolerates a missing or broken file", () => {
    const p = addPart(empty, "led", ["uno"], 10, 20);
    expect(parseParts(partsText(p))).toEqual(p);
    expect(parseParts(undefined)).toEqual(empty);
    expect(parseParts("{nope")).toEqual(empty);
  });

  it("ids never clash with devices or other parts", () => {
    let p = empty;
    for (let i = 0; i < 4; i++) p = addPart(p, "button", ["button"], 0, 0);
    const ids = p.parts.map((x) => x.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids).not.toContain("button");
  });

  it("an input takes one wire; removing a part removes its wires", () => {
    let p = addPart(addPart(empty, "button", [], 0, 0), "switch", [], 0, 0);
    p = addWire(p, { from: { node: "button", port: "out" }, to: { node: "uno", port: "btn" } });
    p = addWire(p, { from: { node: "switch", port: "out" }, to: { node: "uno", port: "btn" } });
    expect(p.wires).toHaveLength(1);
    expect(p.wires[0]?.from.node).toBe("switch");
    expect(removePart(p, "switch").wires).toHaveLength(0);
  });
});

describe("actions to scenarios", () => {
  it("a press is true for 150 ms, delivered to the wired device input", () => {
    let p = addPart(empty, "button", [], 0, 0);
    p = addWire(p, { from: { node: "button", port: "out" }, to: { node: "uno", port: "btn" } });
    expect(scenarios(p, press("button", 1_000_000_000))).toEqual({
      uno: ["at 1000000000 ns: btn = true", "at 1150000000 ns: btn = false"],
    });
  });

  it("lines are in time order and the value at t is the last action at or before t", () => {
    let p = addPart(empty, "pot", [], 0, 0);
    p = addWire(p, { from: { node: "pot", port: "out" }, to: { node: "uno", port: "a0" } });
    const action = fc.record({ t_ns: fc.integer({ min: 0, max: 1e10 }), value: fc.integer({ min: 0, max: 1023 }).map(String) });
    fc.assert(
      fc.property(fc.array(action, { maxLength: 15 }), fc.integer({ min: 0, max: 1e10 }), (list, t) => {
        const actions = list.map((a) => ({ ...a, part: "pot" }));
        const lines = scenarios(p, actions).uno ?? [];
        const times = lines.map((l) => Number(/at (\d+) ns/.exec(l)?.[1]));
        expect(times).toEqual([...times].sort((a, b) => a - b));
        const sorted = [...actions].sort((a, b) => a.t_ns - b.t_ns);
        const last = sorted.filter((a) => a.t_ns <= t).at(-1)?.value ?? null;
        expect(partValueAt(sorted, "pot", t)).toBe(last);
      }),
    );
  });
});

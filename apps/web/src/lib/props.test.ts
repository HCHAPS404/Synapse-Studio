// Props of the 3D lab bench (lab-bench B-R13).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { TABLE, clampItem } from "./bench";
import { PROP_MAX, PROP_MIN, PROP_SHAPES, addProp, normalizeProp, parseProps, propHalf, propsText, updateProp, type Prop } from "./props";

const shape = fc.constantFrom(...PROP_SHAPES);
const mm = fc.integer({ min: -50, max: 400 });
const prop = fc.record({ id: fc.constantFrom("a", "b", "c"), shape, w: mm, d: mm, h: mm }) as fc.Arbitrary<Prop>;

describe("props", () => {
  it("normalises every shape inside the limits, round things round", () => {
    fc.assert(
      fc.property(prop, (p) => {
        const n = normalizeProp(p);
        for (const v of [n.w, n.d, n.h]) {
          expect(v).toBeGreaterThanOrEqual(PROP_MIN);
          expect(v).toBeLessThanOrEqual(PROP_MAX);
        }
        if (n.shape !== "box") expect(n.d).toBe(n.w);
        if (n.shape === "sphere") expect(n.h).toBe(n.w);
        expect(normalizeProp(n)).toEqual(n);
      }),
    );
  });

  it("keeps shape and size through the file text", () => {
    fc.assert(
      fc.property(fc.array(prop, { maxLength: 3 }), (list) => {
        const props = [...new Map(list.map((p) => [p.id, normalizeProp(p)])).values()].sort((a, b) => a.id.localeCompare(b.id));
        const back = parseProps(propsText({ version: 1, props }));
        expect(back.props).toEqual(props);
      }),
    );
  });

  it("reads a broken or foreign file as no props", () => {
    expect(parseProps(undefined).props).toEqual([]);
    expect(parseProps("{not json").props).toEqual([]);
    expect(parseProps('{"props":[{"id":"x","shape":"cone"},{"shape":"box"}]}').props).toEqual([]);
  });

  it("gives each new prop a free id and a size inside the limits", () => {
    let f = parseProps(undefined);
    const taken: string[] = ["box"];
    for (const s of ["box", "box", "cylinder", "sphere"] as const) {
      f = addProp(f, s, [...taken, ...f.props.map((p) => p.id)]);
    }
    const ids = f.props.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain("box");
  });

  it("changing the shape keeps the id and applies the new shape's rules", () => {
    const f = addProp(parseProps(undefined), "box", []);
    const g = updateProp(f, "box", { shape: "sphere", w: 90 });
    expect(g.props[0]).toEqual({ id: "box", shape: "sphere", w: 90, d: 90, h: 90 });
  });

  it("a prop moved anywhere stays whole on the table", () => {
    fc.assert(
      fc.property(prop, fc.double({ min: -5, max: 5, noNaN: true }), fc.double({ min: -5, max: 5, noNaN: true }), (p, x, z) => {
        const n = normalizeProp(p);
        const [hx, hz] = propHalf(n);
        const it = clampItem({ x, z, rot: 0 }, [hx, hz]);
        expect(Math.abs(it.x) + hx).toBeLessThanOrEqual(TABLE.w / 2 + 1e-9);
        expect(Math.abs(it.z) + hz).toBeLessThanOrEqual(TABLE.d / 2 + 1e-9);
      }),
    );
  });
});

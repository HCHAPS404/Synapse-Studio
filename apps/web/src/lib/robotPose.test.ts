// The SCARA pose from `MOVE` events (lab-bench B-R12).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HOME_POSE, MOVE_NS, SCARA, forward, inverse, parseTarget, poseAt, type MoveEvent, type Pose } from "./robotPose";

const move = (t_ns: number, value: string): MoveEvent => ({ t_ns, kind: "MOVE", name: "ptp", value });

describe("targets", () => {
  it("reads joint targets and rejects what is not a pose of this arm", () => {
    expect(parseTarget("joints(40, 60, -80, 0) deg")).toEqual([40, 60, -80, 0]);
    expect(parseTarget("joints(0, -30, 60, 0, 60, 0) deg")).toBeNull();
    expect(parseTarget("nonsense")).toBeNull();
  });

  it("keeps targets inside the joint limits", () => {
    const p = parseTarget("joints(500, -500, 90, 1000) deg");
    expect(p).toEqual([SCARA.limits[0][1], SCARA.limits[1][0], SCARA.limits[2][1], SCARA.limits[3][1]]);
  });

  it("inverse then forward lands on the same point, for any reachable point", () => {
    fc.assert(
      fc.property(fc.double({ min: -120, max: 120, noNaN: true }), fc.double({ min: 15, max: 125, noNaN: true }), fc.double({ min: -150, max: 0, noNaN: true }), (j1, j2, j3) => {
        const want = forward([j1, j2, j3, 0]);
        const got = forward(inverse(want.x, want.y, want.z));
        expect(got.x).toBeCloseTo(want.x, 4);
        expect(got.y).toBeCloseTo(want.y, 4);
        expect(got.z).toBeCloseTo(want.z, 6);
      }),
    );
  });

  it("an xyz target is turned into the pose that reaches it", () => {
    const p = parseTarget("xyz(300, 100, 100) mm");
    expect(p).not.toBeNull();
    const f = forward(p as Pose);
    expect([f.x, f.y, f.z].map(Math.round)).toEqual([300, 100, 100]);
  });
});

describe("pose over time", () => {
  const events = [move(0, "joints(0, 0, 0, 0) deg"), move(MOVE_NS, "joints(40, 60, -80, 0) deg"), move(2 * MOVE_NS, "joints(0, 0, 0, 0) deg")];

  it("starts at home, ends at each target and is halfway in the middle of a move", () => {
    expect(poseAt(events, 0)).toEqual(HOME_POSE);
    expect(poseAt(events, 2 * MOVE_NS)).toEqual([40, 60, -80, 0]);
    expect(poseAt(events, 1.5 * MOVE_NS)).toEqual([20, 30, -40, 0]);
    expect(poseAt(events, 9 * MOVE_NS)).toEqual(HOME_POSE);
    expect(poseAt(undefined, 5)).toEqual(HOME_POSE);
  });

  it("never leaves the box between the previous and the next target, and is continuous", () => {
    const target = fc.tuple(fc.integer({ min: -130, max: 130 }), fc.integer({ min: -140, max: 140 }), fc.integer({ min: -150, max: 0 }), fc.integer({ min: -360, max: 360 }));
    fc.assert(
      fc.property(fc.array(target, { minLength: 1, maxLength: 6 }), fc.double({ min: 0, max: 8, noNaN: true }), (targets, secs) => {
        const evs = targets.map((t, i) => move(i * MOVE_NS, `joints(${t.join(", ")}) deg`));
        const t = secs * 1e9;
        const i = Math.min(targets.length - 1, Math.floor(t / MOVE_NS));
        const prev = i === 0 ? HOME_POSE : (targets[i - 1] as Pose);
        const next = targets[i] as Pose;
        const p = poseAt(evs, t);
        p.forEach((v, k) => {
          expect(v).toBeGreaterThanOrEqual(Math.min(prev[k]!, next[k]!) - 1e-9);
          expect(v).toBeLessThanOrEqual(Math.max(prev[k]!, next[k]!) + 1e-9);
        });
        const q = poseAt(evs, t + 1e6);
        q.forEach((v, k) => expect(Math.abs(v - p[k]!)).toBeLessThanOrEqual(Math.abs(next[k]! - prev[k]!) * 0.01 + 1e-6));
      }),
    );
  });
});

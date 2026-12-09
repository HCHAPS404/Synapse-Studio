// Joint angles of the SCARA arm over time, from the `MOVE` events of a run (lab-bench B-R12).
// The interpreter emits one `MOVE` per `move` statement with its target as text and no
// trajectory; each move lasts `move_ns` (1 s today). This module turns that into a pose
// at any time: the arm goes from the previous target to the next one with an eased curve.
//
// Pose = [J1 deg, J2 deg, J3 mm, J4 deg]; J3 is the vertical axis (0 at the top, negative
// down), as in Martin's `robot.json` of the arm. Geometry and limits from that file.

export type Pose = [number, number, number, number];

export const HOME_POSE: Pose = [0, 0, 0, 0];

export const SCARA = {
  /** Link lengths in mm. */
  l1: 225,
  l2: 175,
  /** Height of the tool flange above the base when J3 is 0, in mm. */
  z0: 155.5,
  limits: [
    [-132, 132],
    [-141, 141],
    [-150, 0],
    [-360, 360],
  ] as const,
};

/** Duration of one move; the interpreter's `move_ns`. */
export const MOVE_NS = 1_000_000_000;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function clampPose(p: Pose): Pose {
  return p.map((v, i) => clamp(v, SCARA.limits[i]![0], SCARA.limits[i]![1])) as Pose;
}

/** Where the flange is for a pose (mm, in the base frame). */
export function forward([j1, j2, j3]: Pose): { x: number; y: number; z: number } {
  const a = rad(j1);
  const b = rad(j1 + j2);
  return { x: SCARA.l1 * Math.cos(a) + SCARA.l2 * Math.cos(b), y: SCARA.l1 * Math.sin(a) + SCARA.l2 * Math.sin(b), z: SCARA.z0 + j3 };
}

/** The pose that puts the flange at (x, y, z) mm; the first elbow side that fits the limits, clamped when out of reach. */
export function inverse(x: number, y: number, z: number, yaw = 0): Pose {
  const { l1, l2 } = SCARA;
  const c2 = clamp((x * x + y * y - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1);
  const base = Math.acos(c2);
  const tries = [base, -base].map((b2) => {
    const j1 = Math.atan2(y, x) - Math.atan2(l2 * Math.sin(b2), l1 + l2 * Math.cos(b2));
    return [deg(j1), deg(b2)] as const;
  });
  const fits = (j: readonly [number, number]) => j[0] >= SCARA.limits[0][0] && j[0] <= SCARA.limits[0][1] && j[1] >= SCARA.limits[1][0] && j[1] <= SCARA.limits[1][1];
  const [j1, j2] = tries.find(fits) ?? tries[0]!;
  return clampPose([j1, j2, z - SCARA.z0, yaw]);
}

const numbers = (text: string) => text.split(",").map((s) => Number(s.trim()));

/** The pose of a `MOVE` target (`joints(a, b, c, d) deg` or `xyz(x, y, z) mm`), or `null` when it is neither. */
export function parseTarget(value: string): Pose | null {
  const j = /joints\(([^)]*)\)/.exec(value);
  if (j?.[1]) {
    const n = numbers(j[1]);
    return n.length === 4 && n.every(Number.isFinite) ? clampPose(n as Pose) : null;
  }
  const p = /xyz\(([^)]*)\)/.exec(value);
  if (p?.[1]) {
    const n = numbers(p[1]);
    return n.length >= 3 && n.every(Number.isFinite) ? inverse(n[0]!, n[1]!, n[2]!, n[3] ?? 0) : null;
  }
  return null;
}

const ease = (u: number) => u * u * (3 - 2 * u);

export interface MoveEvent {
  t_ns: number;
  kind: string;
  name: string;
  value: string;
}

/** The pose at time `t`: moves in order, each easing from the last target over `moveNs`. */
export function poseAt(events: MoveEvent[] | undefined, t: number, moveNs: number = MOVE_NS): Pose {
  let from: Pose = HOME_POSE;
  for (const e of events ?? []) {
    if (e.kind !== "MOVE") continue;
    const to = parseTarget(e.value);
    if (!to) continue;
    if (t < e.t_ns) break;
    const u = clamp((t - e.t_ns) / moveNs, 0, 1);
    if (u < 1) return from.map((v, i) => v + (to[i]! - v) * ease(u)) as Pose;
    from = to;
  }
  return from;
}

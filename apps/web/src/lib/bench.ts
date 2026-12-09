// The 3D lab bench (spec lab-bench): where every device and part sits on the bench
// (`system.bench.json`), the library of things the user can take, the conversion of a
// sensor's environment to the ADC code the program reads, and the pin role each part
// needs. Parts, wires and links stay in their own files, so the diagram is unchanged.
import { BENCH } from "@/lib/layout";
import type { IoRole } from "@/lib/pinRoles";
import type { DeviceKind } from "@/lib/projects";
import type { PartKind } from "@/lib/parts";
import { PROP_SHAPES, type PropShape } from "@/lib/props";
import type { BoardPin, TargetIndex } from "@/lib/targets";

export { BENCH };

/**
 * Bench top in metres: x from −W/2 to W/2 (left to right), z from −D/2 (back) to D/2.
 * A lab workbench: room for a PLC training bench and a robot arm next to the boards.
 */
export const TABLE = { w: 1.6, d: 0.8 };

/** Half of the square an item takes on the bench, for the layout and the camera. */
export const FOOTPRINT = { device: 0.065, part: 0.025 };

/** Half extents (x, z) of an item on the bench. */
export type Half = [number, number];

export interface BenchItem {
  x: number;
  z: number;
  /** Degrees about the vertical. */
  rot: number;
}

export interface Bench {
  version: 1;
  items: Record<string, BenchItem>;
}

const finite = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

export function parseBench(text: string | undefined): Bench {
  try {
    const b = JSON.parse(text ?? "") as { items?: Record<string, Partial<BenchItem>> };
    const items: Record<string, BenchItem> = {};
    for (const [id, it] of Object.entries(b.items ?? {})) items[id] = clampItem({ x: finite(it?.x, 0), z: finite(it?.z, 0), rot: finite(it?.rot, 0) });
    return { version: 1, items };
  } catch {
    return { version: 1, items: {} };
  }
}

/** Canonical text: sorted ids, positions to the millimetre. */
export function benchText(b: Bench): string {
  const items = Object.fromEntries(
    Object.entries(b.items)
      .sort(([a], [c]) => a.localeCompare(c))
      .map(([id, it]) => [id, { x: round3(it.x), z: round3(it.z), rot: Math.round(it.rot) % 360 }]),
  );
  return `${JSON.stringify({ version: 1, items }, null, 2)}\n`;
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;
const MARGIN = 0.05;

/** Keeps an item on the table: the default margin, or its whole footprint (`half`) when it is big. */
export function clampItem(it: BenchItem, half?: Half): BenchItem {
  const margin = half ? Math.max(half[0], half[1]) + 0.01 : MARGIN;
  const hx = TABLE.w / 2 - margin;
  const hz = TABLE.d / 2 - margin;
  return { x: Math.min(hx, Math.max(-hx, it.x)), z: Math.min(hz, Math.max(-hz, it.z)), rot: ((it.rot % 360) + 360) % 360 };
}

const STEP = 0.02;
const GAP = 0.01;
const EDGE = 0.01;
const range = (from: number, to: number) => {
  const out: number[] = [];
  for (let v = from; from <= to ? v <= to + 1e-9 : v >= to - 1e-9; v += from <= to ? STEP : -STEP) out.push(Math.round(v * 1000) / 1000);
  return out;
};

/**
 * Positions for every device and part: saved ones as they are, new ones on the first
 * spot where their footprint fits on the table without touching another one. Devices
 * go to the back, from the middle outwards; parts go in rows in front of them, left to
 * right, as on a real bench. `half` gives each item's half extents (x, z) at rot 0.
 */
export function placeAll(b: Bench, devices: string[], parts: string[], half?: (id: string) => Half | undefined): Record<string, BenchItem> {
  const out: Record<string, BenchItem> = { ...b.items };
  const isDevice = new Set(devices);
  const halfOf = (id: string): Half => {
    const h = half?.(id) ?? (isDevice.has(id) ? [FOOTPRINT.device, FOOTPRINT.device] : [FOOTPRINT.part, FOOTPRINT.part]);
    const r = out[id]?.rot ?? 0;
    return Math.round(r / 90) % 2 === 1 ? [h[1], h[0]] : h;
  };
  const [W, D] = [TABLE.w / 2 - EDGE, TABLE.d / 2 - EDGE];
  const clear = (x: number, z: number, [hx, hz]: Half) =>
    Math.abs(x) + hx <= W + 1e-9 &&
    Math.abs(z) + hz <= D + 1e-9 &&
    !Object.entries(out).some(([id, t]) => {
      const [ox, oz] = halfOf(id);
      return Math.abs(t.x - x) < hx + ox + GAP && Math.abs(t.z - z) < hz + oz + GAP;
    });
  const first = (h: Half, xs: number[], zs: number[]): BenchItem | null => {
    for (const z of zs) for (const x of xs) if (clear(x, z, h)) return { x, z, rot: 0 };
    return null;
  };
  // Middle outwards: 0, −s, +s, −2s… so devices stay in front of the camera.
  const middle = range(0, W).flatMap((x) => (x === 0 ? [0] : [-x, x]));
  const all = range(-D, D);
  for (const id of devices) {
    if (out[id]) continue;
    const h = halfOf(id);
    out[id] = first(h, middle, range(-D + h[1], D)) ?? { x: 0, z: 0, rot: 0 };
  }
  for (const id of parts) {
    if (out[id]) continue;
    const h = halfOf(id);
    const xs = [...range(-0.25, W), ...range(-0.27, -W)];
    out[id] = first(h, xs, range(0.1, D)) ?? first(h, middle, all) ?? { x: 0, z: 0, rot: 0 };
  }
  return out;
}

export function moveItem(b: Bench, id: string, it: BenchItem, half?: Half): Bench {
  return { ...b, items: { ...b.items, [id]: clampItem(it, half) } };
}

export function removeItem(b: Bench, id: string): Bench {
  const items = { ...b.items };
  delete items[id];
  return { ...b, items };
}

// ---------------------------------------------------------------- library

export type LibraryGroup = "boards" | "controllers" | "inputs" | "outputs" | "sensors" | "props";

export type LibraryEntry =
  | { key: string; group: LibraryGroup; what: "device"; kind: DeviceKind; type: string }
  | { key: string; group: LibraryGroup; what: "part"; part: PartKind }
  | { key: string; group: LibraryGroup; what: "prop"; shape: PropShape };

const PART_GROUP: Record<PartKind, LibraryGroup> = {
  button: "inputs",
  switch: "inputs",
  pot: "inputs",
  limit: "inputs",
  led: "outputs",
  buzzer: "outputs",
  relay: "outputs",
  motor: "outputs",
  temp: "sensors",
  light: "sensors",
  distance: "sensors",
};

/** Everything the user can take: every board, the other device manifests, every part. */
export function library(t: TargetIndex): LibraryEntry[] {
  const boards: LibraryEntry[] = t.boards.map((b) => ({ key: `device:${b.name}`, group: "boards", what: "device", kind: b.kind as DeviceKind, type: b.name }));
  const others: LibraryEntry[] = t.devices
    .filter((d) => d.kind === "plc" || d.kind === "robot" || d.kind === "host")
    .map((d) => ({ key: `device:${d.name}`, group: "controllers", what: "device", kind: d.kind as DeviceKind, type: d.name }));
  const parts: LibraryEntry[] = (Object.keys(PART_GROUP) as PartKind[]).map((p) => ({ key: `part:${p}`, group: PART_GROUP[p], what: "part", part: p }));
  const props: LibraryEntry[] = PROP_SHAPES.map((shape) => ({ key: `prop:${shape}`, group: "props", what: "prop", shape }));
  return [...boards, ...others, ...parts, ...props];
}

// ---------------------------------------------------------------- sensors

export type SensorKind = "temp" | "light" | "distance";

export interface SensorSpec {
  unit: string;
  min: number;
  max: number;
  step: number;
  initial: number;
  /** Environment value → 10-bit ADC code (5 V reference). */
  toCode: (env: number) => number;
  /** ADC code → environment value (for display). */
  fromCode: (code: number) => number;
}

const ADC_MAX = 1023;
const code = (v: number) => Math.round(Math.min(ADC_MAX, Math.max(0, v)));

/** Temperature sensor at 10 mV/°C; light sensor linear to 1000 lux; distance sensor linear to 200 cm. */
export const SENSORS: Record<SensorKind, SensorSpec> = {
  temp: { unit: "°C", min: -10, max: 110, step: 0.5, initial: 25, toCode: (c) => code(((c * 0.01) / 5) * ADC_MAX), fromCode: (k) => (k / ADC_MAX) * 5 * 100 },
  light: { unit: "lx", min: 0, max: 1000, step: 10, initial: 300, toCode: (lx) => code((lx / 1000) * ADC_MAX), fromCode: (k) => (k / ADC_MAX) * 1000 },
  distance: { unit: "cm", min: 2, max: 200, step: 1, initial: 50, toCode: (cm) => code((cm / 200) * ADC_MAX), fromCode: (k) => (k / ADC_MAX) * 200 },
};

export const isSensor = (k: PartKind): k is SensorKind => k === "temp" || k === "light" || k === "distance";

// ---------------------------------------------------------------- pin roles

/** The `io` role a part needs on the pin it is wired to. */
export function partRole(kind: PartKind): IoRole {
  switch (kind) {
    case "button":
    case "switch":
    case "limit":
      return "input_pullup";
    case "pot":
    case "temp":
    case "light":
    case "distance":
      return "analog";
    default:
      return "output";
  }
}

/** Board pins that can take the role a part needs. */
export function pinsFor(kind: PartKind, pins: BoardPin[]): BoardPin[] {
  const role = partRole(kind);
  return pins.filter((p) => (role === "analog" ? p.functions.some((f) => /^adc/.test(f)) : p.functions.includes("gpio")));
}

// ---------------------------------------------------------------- device panels

/**
 * Which node of a device model each port uses (lab-bench B-R6 v2): a PLC input on the
 * switch of its address (`%I0.0` -> the first switch, `%I1.2` -> the 11th), an output on
 * its lamp, the rest in order on the free ones; ports without a switch or lamp plug into
 * the model's terminal node.
 */
export function portNodes(
  ports: { name: string; direction: string }[],
  source: string,
  model: { inputs: string[]; outputs: string[]; plug: string },
): Record<string, string> {
  const out: Record<string, string> = {};
  const used = new Set<string>();
  const listOf = (dir: string) => (dir === "in" ? model.inputs : dir === "out" ? model.outputs : []);
  for (const p of ports) {
    const m = new RegExp(`^\\s+${p.name}\\s*:\\s*\\w+\\s*@\\s*%[IQ]X?(\\d+)\\.(\\d+)`, "m").exec(source);
    const node = m ? listOf(p.direction)[Number(m[1]) * 8 + Number(m[2])] : undefined;
    if (node && !used.has(node)) {
      out[p.name] = node;
      used.add(node);
    }
  }
  for (const p of ports) {
    if (out[p.name]) continue;
    const node = listOf(p.direction).find((n) => !used.has(n));
    if (node) used.add(node);
    out[p.name] = node ?? model.plug;
  }
  return out;
}

/** The action id of a device's own panel input (a switch on the PLC bench). */
export const panelId = (device: string, port: string) => `${device}/${port}`;

/**
 * Adds the inputs flipped on devices' own panels (`<device>/<port>` actions) to the
 * scenario lines of the parts, in time order per device.
 */
export function withPanelInputs(base: Record<string, string[]>, actions: { t_ns: number; part: string; value: string }[]): Record<string, string[]> {
  const lines: Record<string, { t: number; line: string }[]> = {};
  for (const [d, ls] of Object.entries(base)) lines[d] = ls.map((line) => ({ t: Number(/^at (\d+) ns/.exec(line)?.[1] ?? 0), line }));
  for (const a of actions) {
    const [device, port] = a.part.split("/");
    if (!device || !port) continue;
    (lines[device] ??= []).push({ t: a.t_ns, line: `at ${a.t_ns} ns: ${port} = ${a.value}` });
  }
  return Object.fromEntries(Object.entries(lines).map(([d, l]) => [d, l.sort((a, b) => a.t - b.t).map((x) => x.line)]));
}

/** A free `io` name for a part: its own id when free, otherwise id2, id3… */
export function ioNameFor(id: string, taken: string[]): string {
  if (!taken.includes(id)) return id;
  for (let i = 2; ; i++) if (!taken.includes(`${id}${i}`)) return `${id}${i}`;
}

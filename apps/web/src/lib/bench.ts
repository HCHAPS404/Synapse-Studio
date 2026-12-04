// The 3D lab bench (spec lab-bench): where every device and part sits on the bench
// (`system.bench.json`), the library of things the user can take, the conversion of a
// sensor's environment to the ADC code the program reads, and the pin role each part
// needs. Parts, wires and links stay in their own files, so the diagram is unchanged.
import type { IoRole } from "@/lib/pinRoles";
import type { DeviceKind } from "@/lib/projects";
import type { PartKind } from "@/lib/parts";
import type { BoardPin, TargetIndex } from "@/lib/targets";

export const BENCH = "system.bench.json";

/** Bench top in metres: x from −W/2 to W/2 (left to right), z from −D/2 (back) to D/2. */
export const TABLE = { w: 1.0, d: 0.6 };

/** Half of the square an item takes on the bench, for the layout and the camera. */
export const FOOTPRINT = { device: 0.065, part: 0.025 };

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

export function clampItem(it: BenchItem): BenchItem {
  const hx = TABLE.w / 2 - MARGIN;
  const hz = TABLE.d / 2 - MARGIN;
  return { x: Math.min(hx, Math.max(-hx, it.x)), z: Math.min(hz, Math.max(-hz, it.z)), rot: ((it.rot % 360) + 360) % 360 };
}

/**
 * Positions for every device and part: saved ones as they are, new ones on the first
 * spot whose footprint is free (devices in rows at the back, starting in the middle;
 * parts in rows in front of them, left to right, as on a real bench).
 */
export function placeAll(b: Bench, devices: string[], parts: string[]): Record<string, BenchItem> {
  const out: Record<string, BenchItem> = { ...b.items };
  const isDevice = new Set(devices);
  const half = (id: string) => (isDevice.has(id) ? FOOTPRINT.device : FOOTPRINT.part);
  const free = (h: number, xs: number[], zs: number[]): BenchItem => {
    for (const z of zs)
      for (const x of xs)
        if (!Object.entries(out).some(([id, t]) => Math.abs(t.x - x) < h + half(id) && Math.abs(t.z - z) < h + half(id))) return { x, z, rot: 0 };
    return { x: 0, z: 0, rot: 0 };
  };
  const back = [0, -0.15, 0.15, -0.3, 0.3];
  const front = [-0.15, -0.09, -0.03, 0.03, 0.09, 0.15, -0.27, -0.21, 0.21, 0.27];
  for (const id of devices) out[id] ??= free(FOOTPRINT.device, back, [-0.08, -0.215]);
  for (const id of parts) out[id] ??= free(FOOTPRINT.part, front, [0.06, 0.12, 0.18]);
  return out;
}

export function moveItem(b: Bench, id: string, it: BenchItem): Bench {
  return { ...b, items: { ...b.items, [id]: clampItem(it) } };
}

export function removeItem(b: Bench, id: string): Bench {
  const items = { ...b.items };
  delete items[id];
  return { ...b, items };
}

// ---------------------------------------------------------------- library

export type LibraryGroup = "boards" | "controllers" | "inputs" | "outputs" | "sensors";

export type LibraryEntry =
  | { key: string; group: LibraryGroup; what: "device"; kind: DeviceKind; type: string }
  | { key: string; group: LibraryGroup; what: "part"; part: PartKind };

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
  return [...boards, ...others, ...parts];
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

/** A free `io` name for a part: its own id when free, otherwise id2, id3… */
export function ioNameFor(id: string, taken: string[]): string {
  if (!taken.includes(id)) return id;
  for (let i = 2; ; i++) if (!taken.includes(`${id}${i}`)) return `${id}${i}`;
}

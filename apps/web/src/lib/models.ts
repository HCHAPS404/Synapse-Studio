// 3D board models made by Martin in Blender (`pnpm build:models`): a .glb whose pin and
// LED objects are named `pin_<id>` / `led_<id>`, and a `synapse-pinout` file that maps
// them to board labels and chip pins.

export interface PinoutPin {
  id: string;
  label: string;
  kind: string;
  chipPin: string | null;
  functions: string[];
  node: string;
  aliasOf?: string;
  /** Other names printed or used for this pin (TXD, SCK, LED L…). */
  names?: string[];
}

export interface PinoutLed {
  id: string;
  node: string;
  chipPin: string | null;
}

export interface Pinout {
  format: "synapse-pinout";
  board: string;
  title: string;
  size_mm: [number, number, number];
  pins: PinoutPin[];
  leds: PinoutLed[];
}

export interface BoardModel {
  glb: string;
  pinout: Pinout;
  /** URL of the pinout diagram (Martin's `pinout.svg`), when the model has one. */
  svg?: string;
}

let index: Promise<Record<string, { glb: string; pinout: string; svg?: string }>> | null = null;

// `index.local.json` (git-ignored) lists every model built on this PC; the committed
// `index.json` lists only the boards cleared for publishing (see build-models.mjs).
function loadIndex() {
  const get = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : null));
  index ??= get("/models/index.local.json")
    .catch(() => null)
    .then((local) => local ?? get("/models/index.json"))
    .then((i) => i ?? {})
    .catch(() => ({}));
  return index;
}

/** The model of a board, or `null` when there is none (the IDE draws a simple board). */
export async function loadBoardModel(board: string): Promise<BoardModel | null> {
  const entry = (await loadIndex())[board];
  if (!entry) return null;
  const r = await fetch(entry.pinout);
  if (!r.ok) return null;
  return { glb: entry.glb, pinout: (await r.json()) as Pinout, svg: entry.svg };
}

/**
 * A device drawn with a model of its own on the lab bench (Martin's robot arm and PLC
 * training bench), from `public/models/devices.json` (built by `build-models.mjs`).
 */
export interface DeviceModel {
  id: string;
  kind: "robot" | "plc";
  glb: string;
  title: string;
  /** Footprint on the bench in metres (x, z). */
  size: [number, number];
  /** Digital inputs of the model in order: switch nodes (`sw_I1`, `sw_I2`…). */
  inputs: string[];
  /** Digital outputs of the model in order: pilot lamp nodes (`pilot_O1`…). */
  outputs: string[];
  /** Node where a cable plugs in when its port has no switch or lamp. */
  plug: string;
}

let devices: Promise<Record<string, DeviceModel>> | null = null;

/** Device manifest name -> its model (only manifests that have one). */
export function loadDeviceModels(): Promise<Record<string, DeviceModel>> {
  devices ??= fetch("/models/devices.json")
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, DeviceModel>>) : {}))
    .catch(() => ({}));
  return devices;
}

/** A pin of the pinout diagram, with the key its choices are saved under. */
export interface DiagramPin extends PinoutPin {
  /** The label, or the id when another pin has the same label (GND, 5V…). */
  key: string;
}

export function diagramPins(pinout: Pinout): DiagramPin[] {
  const count = new Map<string, number>();
  for (const p of pinout.pins) count.set(p.label, (count.get(p.label) ?? 0) + 1);
  return pinout.pins.map((p) => ({ ...p, key: count.get(p.label) === 1 ? p.label : p.id }));
}

/** The SVG text of a pinout diagram (built and sanitized by `build-models.mjs`). */
export async function loadPinoutSvg(url: string): Promise<string | null> {
  try {
    const r = await fetch(url);
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}

/** Chip pins that are "on" at time `t`, given io -> chip pin and the trace. */
export function onChipPins(
  events: { t_ns: number; kind: string; name: string; value: string }[],
  pinOf: Record<string, string>,
  t: number,
): Set<string> {
  const state = new Map<string, boolean>();
  for (const e of events) {
    if (e.t_ns > t) break;
    if (e.kind === "OUT" && pinOf[e.name]) state.set(e.name, e.value === "true" || (e.value !== "false" && e.value !== "0"));
  }
  const on = new Set<string>();
  for (const [io, v] of state) if (v) on.add(pinOf[io] as string);
  return on;
}

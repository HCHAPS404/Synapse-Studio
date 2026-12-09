// Electronic components of the lab (LED, button, switch, potentiometer, buzzer) and
// their wires to device pins. Stored in `system.parts.json` next to the cell, because a
// cell links devices only. The user's actions during a simulation (press, toggle, turn)
// become scenario inputs of the device the component is wired to.

import { PARTS } from "@/lib/layout";

export type PartKind =
  | "led"
  | "button"
  | "switch"
  | "pot"
  | "buzzer"
  // 3D lab bench (lab-bench B-R2): a limit switch, sensors set by their environment,
  // and driven actuators.
  | "limit"
  | "temp"
  | "light"
  | "distance"
  | "relay"
  | "motor";

export interface Part {
  id: string;
  kind: PartKind;
  x: number;
  y: number;
  /** Physical LED colour. */
  color?: "red" | "green" | "yellow" | "blue";
}

export interface PartWire {
  from: { node: string; port: string };
  to: { node: string; port: string };
}

export interface PartsFile {
  version: 1;
  parts: Part[];
  wires: PartWire[];
}

export interface Action {
  t_ns: number;
  part: string;
  /** Scenario value: "true", "false" or a number. */
  value: string;
}

export { PARTS };

/** Pins of each kind: components that drive a signal have `out`, the others `in`. */
export const PART_PINS: Record<PartKind, { pin: "in" | "out"; analog: boolean }> = {
  led: { pin: "in", analog: false },
  buzzer: { pin: "in", analog: false },
  relay: { pin: "in", analog: false },
  motor: { pin: "in", analog: false },
  button: { pin: "out", analog: false },
  switch: { pin: "out", analog: false },
  limit: { pin: "out", analog: false },
  pot: { pin: "out", analog: true },
  temp: { pin: "out", analog: true },
  light: { pin: "out", analog: true },
  distance: { pin: "out", analog: true },
};

/** How long a click on a push button holds it down. */
export const PRESS_NS = 150_000_000;
/** Full scale of the potentiometer (a 10-bit ADC reading). */
export const POT_MAX = 1023;

export function parseParts(text: string | undefined): PartsFile {
  try {
    const p = JSON.parse(text ?? "") as Partial<PartsFile>;
    return { version: 1, parts: p.parts ?? [], wires: p.wires ?? [] };
  } catch {
    return { version: 1, parts: [], wires: [] };
  }
}

export function partsText(p: PartsFile): string {
  return `${JSON.stringify(p, null, 2)}\n`;
}

export function addPart(p: PartsFile, kind: PartKind, taken: string[], x: number, y: number): PartsFile {
  let id: string = kind;
  for (let i = 2; taken.includes(id) || p.parts.some((q) => q.id === id); i++) id = `${kind}${i}`;
  const part: Part = { id, kind, x, y, ...(kind === "led" ? { color: "red" as const } : {}) };
  return { ...p, parts: [...p.parts, part] };
}

/** Removes a component and every wire to it. */
export function removePart(p: PartsFile, id: string): PartsFile {
  return {
    ...p,
    parts: p.parts.filter((q) => q.id !== id),
    wires: p.wires.filter((w) => w.from.node !== id && w.to.node !== id),
  };
}

/** Adds a wire; an input pin takes one wire, so an older wire into it is replaced. */
export function addWire(p: PartsFile, w: PartWire): PartsFile {
  const wires = p.wires.filter((x) => !(x.to.node === w.to.node && x.to.port === w.to.port));
  return { ...p, wires: [...wires, w] };
}

/** Value of a component's output at time `t` from the user's actions. */
export function partValueAt(actions: Action[], part: string, t: number): string | null {
  let v: string | null = null;
  for (const a of actions) if (a.part === part && a.t_ns <= t) v = a.value;
  return v;
}

/** Actions of a click on a push button at `t`: pressed, then released. */
export function press(part: string, t: number): Action[] {
  return [
    { t_ns: t, part, value: "true" },
    { t_ns: t + PRESS_NS, part, value: "false" },
  ];
}

/**
 * Scenario lines per device from the user's actions on the components wired to it
 * (`at <t> ns: <port> = <value>`), in time order.
 */
export function scenarios(parts: PartsFile, actions: Action[]): Record<string, string[]> {
  const ids = new Set(parts.parts.map((p) => p.id));
  const out: Record<string, { t: number; line: string }[]> = {};
  for (const w of parts.wires) {
    if (!ids.has(w.from.node) || ids.has(w.to.node)) continue;
    for (const a of actions) {
      if (a.part !== w.from.node) continue;
      (out[w.to.node] ??= []).push({ t: a.t_ns, line: `at ${a.t_ns} ns: ${w.to.port} = ${a.value}` });
    }
  }
  return Object.fromEntries(Object.entries(out).map(([d, l]) => [d, l.sort((a, b) => a.t - b.t).map((x) => x.line)]));
}

/** The device output that drives a component's input, if wired. */
export function driverOf(parts: PartsFile, part: string): { device: string; port: string } | null {
  const w = parts.wires.find((x) => x.to.node === part);
  return w ? { device: w.from.node, port: w.from.port } : null;
}

// Our own system simulator for the lab (Martin's side, no cell compiler needed):
// every device program runs in the reference interpreter (compiler WASM, `run`), in
// the order of the links; the outputs of one device are delivered to the inputs of the
// next through each link's timing, as scenario lines. Deterministic.
//
// Link timing model: a value that changes at t is delivered at the next multiple of
// the link period strictly after t (`every`), or at once without a period. The latency
// is compared with the link budget (`within`).
//
// Limits (stated in the UI): a loop of links (A -> B -> A) is simulated in one pass,
// so the second device of the loop does not see the reply of the first; device states
// that are not outputs (memory, timers) are only seen through outputs.
import type { TraceEvent } from "@/compiler/client";
import { MANIFEST, deviceFile } from "@/lib/layout";
import type { Project } from "@/lib/projects";
import { CELL, parseLinks, type Link } from "@/lib/system";

export type Runner = (
  files: Record<string, string>,
  endNs: number,
  scenario: string,
) => Promise<{ ok: true; events: TraceEvent[] } | { ok: false; message: string }>;

export interface Delivery {
  link: number;
  sentNs: number;
  arrivesNs: number;
  value: string;
}

export interface SimResult {
  endNs: number;
  /** Device id -> its trace events (outputs, states, logs). */
  events: Record<string, TraceEvent[]>;
  deliveries: Delivery[];
  /** Links whose latency went over their budget, with the worst latency. */
  overBudget: { link: number; worstNs: number; budgetNs: number }[];
  /** Devices that are part of a loop of links (simulated in one pass). */
  loops: string[];
  errors: { device: string; message: string }[];
}

/** `20 ms` -> nanoseconds; `null` when absent or not a duration. */
export function durationNs(text: string | null): number | null {
  if (!text) return null;
  const m = /^\s*([\d.]+)\s*(ns|us|µs|ms|s|min)\s*$/.exec(text);
  if (!m?.[1] || !m[2]) return null;
  const scale: Record<string, number> = { ns: 1, us: 1e3, "µs": 1e3, ms: 1e6, s: 1e9, min: 6e10 };
  return Math.round(Number(m[1]) * (scale[m[2]] ?? 1));
}

/** When a change at `t` arrives over a link with period `every` (ns, or null). */
export function arrival(t: number, every: number | null): number {
  if (!every || every <= 0) return t;
  return (Math.floor(t / every) + 1) * every;
}

/** Devices ordered so that every link goes forward when possible; loop members last. */
export function order(devices: string[], links: Link[]): { order: string[]; loops: string[] } {
  const indeg = new Map(devices.map((d) => [d, 0]));
  const next = new Map(devices.map((d) => [d, new Set<string>()]));
  for (const l of links) {
    if (l.from.device === l.to.device || !next.has(l.from.device) || !indeg.has(l.to.device)) continue;
    const set = next.get(l.from.device);
    if (set && !set.has(l.to.device)) {
      set.add(l.to.device);
      indeg.set(l.to.device, (indeg.get(l.to.device) ?? 0) + 1);
    }
  }
  const out: string[] = [];
  const ready = devices.filter((d) => indeg.get(d) === 0);
  while (ready.length) {
    const d = ready.shift() as string;
    out.push(d);
    for (const n of next.get(d) ?? []) {
      indeg.set(n, (indeg.get(n) ?? 0) - 1);
      if (indeg.get(n) === 0) ready.push(n);
    }
  }
  const loops = devices.filter((d) => !out.includes(d));
  return { order: [...out, ...loops], loops };
}

export async function simulateSystem(
  project: Project,
  endNs: number,
  run: Runner,
  /** Extra scenario lines per device (inputs the user drives by hand). */
  manual: Record<string, string[]> = {},
): Promise<SimResult> {
  const links = parseLinks(project.files[CELL] ?? "");
  const ids = project.devices.map((d) => d.id);
  const { order: seq, loops } = order(ids, links);
  const manifest = project.files[MANIFEST];
  const result: SimResult = { endNs, events: {}, deliveries: [], overBudget: [], loops, errors: [] };
  const inbox = new Map<string, string[]>(ids.map((d) => [d, [...(manual[d] ?? [])]]));

  for (const id of seq) {
    const source = project.files[deviceFile(id)];
    if (source === undefined) {
      result.errors.push({ device: id, message: `${deviceFile(id)} is missing` });
      continue;
    }
    // The compiler reads only the device's module and the manifest (PL-R6).
    const files: Record<string, string> = { [deviceFile(id)]: source };
    if (manifest !== undefined) files[MANIFEST] = manifest;
    const r = await run(files, endNs, (inbox.get(id) ?? []).join("\n"));
    if (!r.ok) {
      result.errors.push({ device: id, message: r.message });
      result.events[id] = [];
      continue;
    }
    result.events[id] = r.events;
    links.forEach((l, li) => {
      if (l.from.device !== id) return;
      const every = durationNs(l.every);
      const budget = durationNs(l.within);
      let worst = 0;
      for (const e of r.events) {
        if (e.kind !== "OUT" || e.name !== l.from.port) continue;
        const at = arrival(e.t_ns, every);
        if (at > endNs) continue;
        worst = Math.max(worst, at - e.t_ns);
        result.deliveries.push({ link: li, sentNs: e.t_ns, arrivesNs: at, value: e.value });
        inbox.get(l.to.device)?.push(`at ${at} ns: ${l.to.port} = ${e.value}`);
      }
      if (budget !== null && worst > budget) result.overBudget.push({ link: li, worstNs: worst, budgetNs: budget });
    });
  }
  return result;
}

/** Last value of an output at time `t` ("true", "false", a number), or null. */
export function valueAt(events: TraceEvent[] | undefined, name: string, t: number): string | null {
  let v: string | null = null;
  for (const e of events ?? []) {
    if (e.t_ns > t) break;
    if (e.kind === "OUT" && e.name === name) v = e.value;
  }
  return v;
}

/** Value carried by a link at time `t` (the last delivery that has arrived). */
export function linkValueAt(deliveries: Delivery[], link: number, t: number): string | null {
  let v: string | null = null;
  for (const d of deliveries) if (d.link === link && d.arrivesNs <= t) v = d.value;
  return v;
}

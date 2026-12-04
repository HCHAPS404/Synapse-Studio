// The system of a project (P-R6): devices, their ports and the links of `system.neuron`,
// plus diagram positions in `system.layout.json`. Only the lines the diagram owns
// (`device`, `link`) are rewritten; every other line of the cell is kept as written.
import type { Project, ProjectDevice } from "@/lib/projects";

export type Direction = "in" | "out" | "inout";

export interface Port {
  name: string;
  direction: Direction;
}

export interface Link {
  from: { device: string; port: string };
  to: { device: string; port: string };
  medium: string;
  every: string | null;
  within: string | null;
}

export interface Layout {
  version: 1;
  nodes: Record<string, { x: number; y: number }>;
}

export const CELL = "system.neuron";
export const LAYOUT = "system.layout.json";

const LINK_RE =
  /^\s*link\s+(\w+)\.(\w+)\s*->\s*(\w+)\.(\w+)\s+via\s+(\w+)(?:\([^)]*\))?(?:\s+every\s+([\d.]+\s*\w+))?(?:\s+within\s+([\d.]+\s*\w+))?\s*$/;

export function parseLink(line: string): Link | null {
  const m = LINK_RE.exec(line);
  if (!m) return null;
  const [, fd, fp, td, tp, medium, every, within] = m;
  if (!fd || !fp || !td || !tp || !medium) return null;
  return {
    from: { device: fd, port: fp },
    to: { device: td, port: tp },
    medium,
    every: every?.replace(/\s+/, " ") ?? null,
    within: within?.replace(/\s+/, " ") ?? null,
  };
}

export function linkLine(l: Link): string {
  return (
    `  link ${l.from.device}.${l.from.port} -> ${l.to.device}.${l.to.port} via ${l.medium}` +
    (l.every ? ` every ${l.every}` : "") +
    (l.within ? ` within ${l.within}` : "")
  );
}

export function parseLinks(cell: string): Link[] {
  return cell
    .split("\n")
    .map(parseLink)
    .filter((l): l is Link => l !== null);
}

/** Rewrites the link lines of the cell; other lines stay where they are. */
export function setLinks(cell: string, links: Link[]): string {
  const lines = cell.split("\n");
  const kept = lines.filter((l) => !/^\s*link\s/.test(l));
  // New links go after the last device, place or link line, before tags/zones/blocks.
  let at = kept.findIndex((l) => /^cell\s/.test(l)) + 1;
  kept.forEach((l, i) => {
    if (/^\s+(device|place)\s/.test(l)) at = i + 1;
  });
  kept.splice(at, 0, ...links.map(linkLine));
  return kept.join("\n");
}

/** Ports of a device, read from its module: `io` lines and PLC `inputs:` / `outputs:`. */
export function ports(source: string): Port[] {
  const out: Port[] = [];
  const seen = new Set<string>();
  const push = (name: string, direction: Direction) => {
    if (!seen.has(name)) {
      seen.add(name);
      out.push({ name, direction });
    }
  };
  let section: "in" | "out" | null = null;
  for (const line of source.split("\n")) {
    if (/^inputs:\s*$/.test(line)) section = "in";
    else if (/^outputs:\s*$/.test(line)) section = "out";
    else if (/^\S/.test(line)) section = null;
    const io = /^io\s+(\w+)\s*:\s*([\w.]+)/.exec(line);
    if (io?.[1] && io[2]) {
      const kind = io[2];
      push(io[1], /output|pwm|dout/.test(kind) ? "out" : /input|adc|din/.test(kind) ? "in" : "inout");
      continue;
    }
    const sig = /^signal\s+(\w+)\s*:/.exec(line);
    if (sig?.[1]) push(sig[1], "inout");
    const entry = section ? /^\s+(\w+)\s*:\s*\w+/.exec(line) : null;
    if (section && entry?.[1]) push(entry[1], section);
    const circuit = /^circuit\s+\w+\((.*)\)/.exec(line);
    if (circuit?.[1]) {
      for (const p of circuit[1].split(",")) {
        const m = /(\w+)\s*:\s*(in|out)\b/.exec(p);
        if (m?.[1] && m[2]) push(m[1], m[2] as Direction);
      }
    }
  }
  return out;
}

export function devicePorts(p: Project, d: ProjectDevice): Port[] {
  return ports(p.files[`src/${d.id}.neuron`] ?? "");
}

export function parseLayout(text: string | undefined): Layout {
  try {
    const l = JSON.parse(text ?? "") as Partial<Layout>;
    return { version: 1, nodes: l.nodes ?? {} };
  } catch {
    return { version: 1, nodes: {} };
  }
}

export function layoutText(l: Layout): string {
  return `${JSON.stringify(l, null, 2)}\n`;
}

/** Media both devices speak (`mcu`, `plc`, ... as in devices/media). */
export function commonMedia<T extends { name: string; speaks: string[] }>(media: T[], a: string, b: string): T[] {
  return media.filter((m) => m.speaks.includes(a) && m.speaks.includes(b));
}

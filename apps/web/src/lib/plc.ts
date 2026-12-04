// PLC I/O table read from a `for plc` module: the `inputs:` and `outputs:` sections
// (`name: type @ address`) and the rungs, for the I/O monitor of the PLC workbench.

export interface PlcIo {
  name: string;
  type: string;
  address: string;
  direction: "in" | "out";
}

export interface PlcProgram {
  scan: string | null;
  io: PlcIo[];
  rungs: { name: string; lines: string[] }[];
}

export function isPlc(source: string): boolean {
  return /^module\s+\w+\s+for\s+plc\b/m.test(source);
}

export function parsePlc(source: string): PlcProgram {
  const io: PlcIo[] = [];
  const rungs: { name: string; lines: string[] }[] = [];
  let section: "in" | "out" | "rung" | null = null;
  let scan: string | null = null;
  for (const line of source.split("\n")) {
    const top = /^\S/.test(line);
    if (top) {
      section = null;
      const s = /^scan\s+(.+)$/.exec(line);
      if (s?.[1]) scan = s[1].trim();
      if (/^inputs:\s*$/.test(line)) section = "in";
      else if (/^outputs:\s*$/.test(line)) section = "out";
      const r = /^rung\s+(\w+)\s*:/.exec(line);
      if (r?.[1]) {
        section = "rung";
        rungs.push({ name: r[1], lines: [] });
      }
      continue;
    }
    if (section === "in" || section === "out") {
      const m = /^\s+(\w+)\s*:\s*(\w+)\s*@\s*(\S+)/.exec(line);
      if (m?.[1] && m[2] && m[3]) io.push({ name: m[1], type: m[2], address: m[3], direction: section });
    } else if (section === "rung" && line.trim()) {
      rungs[rungs.length - 1]?.lines.push(line.trim());
    }
  }
  return { scan, io, rungs };
}

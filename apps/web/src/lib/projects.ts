// Projects stored in the browser (IndexedDB), with folders, devices and templates.
// Spec: .kiro/specs/projects-and-system/ and project-layout/. The files of the whole system
// are in `sources/` and each device has its own folder (see `lib/layout.ts`); projects
// saved in the old flat layout are migrated when they are read.
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { CELL, LAYOUT, MANIFEST, RESERVED, deviceFile, migrateLayout } from "@/lib/layout";
import { plcBenchSource } from "@/lib/plcBench";
import { blinkTemplate, fpgaTemplate } from "@/lib/program";
import { boardPins, type TargetIndex } from "@/lib/targets";

export type DeviceKind = "mcu" | "plc" | "fpga" | "robot" | "host";

export interface ProjectDevice {
  /** Name used in code and in the cell (`uno`, `plc1`...). */
  id: string;
  kind: DeviceKind;
  /** Board name (`targets/boards`) for a microcontroller, manifest name otherwise. */
  type: string;
}

export interface Project {
  id: string;
  name: string;
  created: number;
  updated: number;
  devices: ProjectDevice[];
  /** Empty folders; folders that contain files are implied by the paths. */
  folders: string[];
  files: Record<string, string>;
}

export type Template = "blank" | "blink" | "system";

const DB = "synapse";
const STORE = "projects";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** A stored project in the current layout; an old one is migrated and saved (PL-R5). */
async function current(p: Project): Promise<Project> {
  const { project, changed } = migrateLayout(p);
  if (changed) await tx("readwrite", (s) => s.put(project));
  return project;
}

export async function listProjects(): Promise<Project[]> {
  const all = await tx<Project[]>("readonly", (s) => s.getAll() as IDBRequest<Project[]>);
  return (await Promise.all(all.map(current))).sort((a, b) => b.updated - a.updated);
}

export async function getProject(id: string): Promise<Project | undefined> {
  const p = await tx<Project | undefined>("readonly", (s) => s.get(id) as IDBRequest<Project | undefined>);
  return p ? current(p) : undefined;
}

export async function saveProject(p: Project): Promise<Project> {
  const next = { ...p, updated: Date.now() };
  await tx("readwrite", (s) => s.put(next));
  return next;
}

export async function deleteProject(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id));
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

// ---------------------------------------------------------------- names and paths

/** A valid Neuron name: lower case, starts with a letter, `[a-z0-9_]`. */
export function toIdent(text: string, fallback = "device"): string {
  const s = text
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return /^[a-z]/.test(s) ? s : `${fallback}${s ? `_${s}` : ""}`;
}

/** Normalises a user path: `/` separators, no leading slash, no `.` or `..` parts. */
export function cleanPath(path: string): string | null {
  const parts = path.replace(/\\/g, "/").split("/").filter((p) => p && p !== ".");
  if (parts.length === 0 || parts.some((p) => p === "..")) return null;
  return parts.join("/");
}

/** Every folder of the project (explicit and implied), sorted. */
export function allFolders(p: Project): string[] {
  const set = new Set(p.folders);
  for (const path of Object.keys(p.files)) {
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) set.add(parts.slice(0, i).join("/"));
  }
  return [...set].sort();
}

// ---------------------------------------------------------------- templates

function manifest(name: string): string {
  return `[package]\nname = "${toIdent(name, "project")}"\nversion = "0.1.0"\nedition = "2026"\n`;
}

export function deviceSource(d: ProjectDevice, targets: TargetIndex): string {
  switch (d.kind) {
    case "mcu": {
      const board = targets.boards.find((b) => b.name === d.type);
      const chip = targets.chips.find((c) => c.name === board?.chip);
      if (!board || !chip) return `module ${d.id} for mcu on ${d.type}\n`;
      return blinkTemplate(board, boardPins(board, chip)).replace(/^module \w+/m, `module ${d.id}`);
    }
    case "plc":
      // The training bench has a panel of switches, buttons and lamps: all of them are ports.
      if (d.type === "yaskawa_mp2600iec") return plcBenchSource(d.id);
      return [
        "## Start/stop latch on a PLC (IEC 61131-3 scan).",
        `module ${d.id} for plc`,
        "scan 10 ms",
        "inputs:",
        "  start: bool @ %I0.0",
        "  stop: bool  @ %I0.1",
        "",
        "outputs:",
        "  motor: bool @ %Q0.0",
        "",
        "rung run_motor:",
        "  motor = (start or motor) and not stop",
        "",
        "safety:",
        "  safe_state:",
        "    motor = false",
        "",
      ].join("\n");
    case "fpga": {
      const board = targets.boards.find((b) => b.name === d.type && b.kind === "fpga");
      if (board) return fpgaTemplate(board, d.id);
      return [
        "## 8-bit counter on the board clock.",
        `module ${d.id} for hdl`,
        "clock sys: 100 MHz @ pin(W5)",
        "circuit counter(count: out bit<8>) on sys:",
        "  reg value: bit<8> = 0",
        "  on rising(sys):",
        "    value = value +% 1",
        "  comb:",
        "    count = value",
        "",
      ].join("\n");
    }
    case "robot":
      // The SCARA has four axes: J1 and J2 in degrees, J3 (vertical) in millimetres, J4 in degrees.
      if (d.type.includes("scara")) {
        return [
          "## Home, a point in front of the arm, and back. J3 is the vertical axis in mm.",
          `module ${d.id} for robot`,
          "point home = joints(0, 0, 0, 0) deg",
          "point pick = joints(40, 60, -80, 0) deg",
          "sequence demo():",
          "  move ptp to home speed 50 %",
          "  move ptp to pick speed 50 %",
          "  move ptp to home speed 50 %",
          "",
        ].join("\n");
      }
      return [
        "## Move to the home position.",
        `module ${d.id} for robot`,
        "point home = joints(0, -30, 60, 0, 60, 0) deg",
        "sequence go_home():",
        "  move ptp to home speed 50 %",
        "",
      ].join("\n");
    case "host":
      return [
        "## A periodic task on a host computer.",
        `module ${d.id} for host`,
        "task heartbeat every 1 s (prio 1):",
        '  log("alive")',
        "",
      ].join("\n");
  }
}

/** Default address of a device in the cell (`usb` for boards, a LAN address otherwise). */
function address(d: ProjectDevice, index: number): string {
  return d.kind === "mcu" ? "usb" : `ip(192.168.0.${10 + index})`;
}

export function cellSource(name: string, devices: ProjectDevice[]): string {
  return [
    "## The system: devices and the links between them.",
    `cell ${toIdent(name, "system")}`,
    ...devices.map((d, i) => `  device ${d.id}: ${d.type} @ ${address(d, i)}`),
    "",
  ].join("\n");
}

/** Initial diagram positions: devices in a row. */
export function layoutSource(devices: ProjectDevice[]): string {
  const nodes = Object.fromEntries(devices.map((d, i) => [d.id, { x: 80 + i * 280, y: 120 }]));
  return `${JSON.stringify({ version: 1, nodes }, null, 2)}\n`;
}

export function createProject(
  name: string,
  template: Template,
  devices: ProjectDevice[],
  targets: TargetIndex,
): Project {
  const files: Record<string, string> = { [MANIFEST]: manifest(name) };
  if (template !== "blank") {
    for (const d of devices) files[deviceFile(d.id)] = deviceSource(d, targets);
  }
  if (template === "system" || devices.length > 1) {
    files[CELL] = cellSource(name, devices);
    files[LAYOUT] = layoutSource(devices);
  }
  const now = Date.now();
  return {
    id: newId(),
    name,
    created: now,
    updated: now,
    devices,
    // Each device has its folder even before it has code.
    folders: template === "blank" ? devices.map((d) => d.id) : [],
    files,
  };
}

/** Adds a device after creation: its source file and a `device` line in the cell. */
export function addDevice(p: Project, d: ProjectDevice, targets: TargetIndex): Project {
  const devices = [...p.devices, d];
  const files = { ...p.files, [deviceFile(d.id)]: deviceSource(d, targets) };
  if (files[CELL] !== undefined) {
    const line = `  device ${d.id}: ${d.type} @ ${address(d, devices.length - 1)}`;
    const cell = files[CELL];
    // After the last device line, or after the `cell` line.
    const lines = cell.split("\n");
    let at = lines.findIndex((l) => /^cell\s/.test(l)) + 1;
    lines.forEach((l, i) => {
      if (/^\s+device\s/.test(l)) at = i + 1;
    });
    lines.splice(at, 0, line);
    files[CELL] = lines.join("\n");
  } else if (devices.length > 1) {
    files[CELL] = cellSource(p.name, devices);
    files[LAYOUT] = layoutSource(devices);
  }
  return { ...p, devices, files };
}

export function duplicateProject(p: Project): Project {
  const now = Date.now();
  return { ...structuredClone(p), id: newId(), name: `${p.name} (copy)`, created: now, updated: now };
}

// ---------------------------------------------------------------- file operations

export function writeFile(p: Project, path: string, text: string): Project {
  return { ...p, files: { ...p.files, [path]: text } };
}

export function addFolder(p: Project, path: string): Project {
  return allFolders(p).includes(path) ? p : { ...p, folders: [...p.folders, path] };
}

/** Removes a file, or a folder with everything inside it. */
export function removePath(p: Project, path: string): Project {
  const inside = (f: string) => f === path || f.startsWith(`${path}/`);
  const files = Object.fromEntries(Object.entries(p.files).filter(([f]) => !inside(f)));
  return { ...p, files, folders: p.folders.filter((f) => !inside(f)) };
}

/** Renames or moves a file or a folder. `null` when the target already exists. */
export function movePath(p: Project, from: string, to: string): Project | null {
  if (from === to) return p;
  if (p.files[to] !== undefined || allFolders(p).includes(to)) return null;
  const map = (f: string) => (f === from ? to : f.startsWith(`${from}/`) ? to + f.slice(from.length) : f);
  const files = Object.fromEntries(Object.entries(p.files).map(([f, t]) => [map(f), t]));
  return { ...p, files, folders: p.folders.map(map) };
}

// ---------------------------------------------------------------- zip

const META = ".synapse/project.json";

export function exportZip(p: Project): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const [path, text] of Object.entries(p.files)) entries[`${p.name}/${path}`] = strToU8(text);
  for (const f of p.folders) entries[`${p.name}/${f}/`] = new Uint8Array();
  entries[`${p.name}/${META}`] = strToU8(JSON.stringify({ devices: p.devices }, null, 2));
  return zipSync(entries);
}

export function importZip(data: Uint8Array, fallbackName: string): Project {
  const raw = unzipSync(data);
  const paths = Object.keys(raw);
  // Strip one common top folder, as written by exportZip and most zip tools.
  const top = paths[0]?.split("/")[0] ?? "";
  const common = top && paths.every((x) => x.startsWith(`${top}/`)) ? `${top}/` : "";
  const files: Record<string, string> = {};
  const folders: string[] = [];
  let devices: ProjectDevice[] = [];
  for (const [path, bytes] of Object.entries(raw)) {
    const rel = path.slice(common.length);
    if (!rel) continue;
    if (rel.endsWith("/")) {
      const f = cleanPath(rel);
      if (f) folders.push(f);
    } else if (rel === META) {
      devices = (JSON.parse(strFromU8(bytes)) as { devices?: ProjectDevice[] }).devices ?? [];
    } else {
      const f = cleanPath(rel);
      if (f) files[f] = strFromU8(bytes);
    }
  }
  const now = Date.now();
  // A zip in the old layout is migrated like a stored project (PL-R5).
  return migrateLayout({ id: newId(), name: common ? top : fallbackName, created: now, updated: now, devices, folders, files }).project;
}

/** A device id that is free in the project and not reserved (PL-R3). */
export function freeDeviceId(p: Project, base: string): string {
  const taken = (id: string) => RESERVED.includes(id) || p.devices.some((d) => d.id === id) || p.files[deviceFile(id)] !== undefined;
  let id = RESERVED.includes(base) ? `${base}1` : base;
  for (let i = 2; taken(id); i++) id = `${base}${i}`;
  return id;
}

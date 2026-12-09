// Where each file of a project lives (spec project-layout PL-R1..PL-R6). Everything that
// belongs to the whole system is in `sources/`; every device has its own folder with its
// module `<id>/<id>.neuron` and the other files it needs. No other module writes these
// paths as literals.

export const SOURCES = "sources";
/** Folder names a device cannot take (PL-R3). */
export const RESERVED = [SOURCES, ".synapse"];

export const MANIFEST = `${SOURCES}/neuron.toml`;
export const CELL = `${SOURCES}/system.neuron`;
export const LAYOUT = `${SOURCES}/system.layout.json`;
export const BENCH = `${SOURCES}/system.bench.json`;
export const PARTS = `${SOURCES}/system.parts.json`;
/** Shape and size of the props on the bench (lab-bench B-R13); their positions are in `BENCH`. */
export const PROPS = `${SOURCES}/system.props.json`;

/** The folder of a device. */
export const deviceDir = (id: string) => id;
/** The Neuron module of a device. */
export const deviceFile = (id: string) => `${id}/${id}.neuron`;
/** The pin choices of a device (pin configurator). */
export const devicePins = (id: string) => `${id}/${id}.pins.json`;
/** A file generated for a device by a translation (`st`, `plcopen.xml`…). */
export const deviceOutput = (id: string, ext: string) => `${id}/${id}.${ext}`;

/** The device a module path belongs to, or `null` for any other path. */
export function deviceOfFile<D extends { id: string }>(devices: D[], path: string | null): D | null {
  if (!path) return null;
  return devices.find((d) => path === deviceFile(d.id)) ?? null;
}

/** An id a device may take: not reserved and not a folder already in use. */
export const isFreeDeviceId = (id: string, taken: (path: string) => boolean) => !RESERVED.includes(id) && !taken(deviceFile(id));

/** Only what the compiler reads: Neuron sources and the manifest (PL-R6). */
export function compilerFiles(files: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(files).filter(([p]) => p.endsWith(".neuron") || p === "neuron.toml" || p.endsWith("/neuron.toml")));
}

const SYSTEM_FILES = ["system.neuron", "system.layout.json", "system.bench.json", "system.parts.json"];

/** The new path of a file in the old layout (`neuron.toml`, `system.*`, `src/<x>.…`), or `null` when it stays. */
export function migratedPath(path: string): string | null {
  if (path === "neuron.toml") return MANIFEST;
  if (SYSTEM_FILES.includes(path)) return `${SOURCES}/${path}`;
  const m = /^src\/([a-z][a-z0-9_]*)\.(neuron|pins\.json)$/.exec(path);
  if (m) return `${m[1]}/${m[1]}.${m[2]}`;
  return null;
}

export interface Layoutable {
  folders: string[];
  files: Record<string, string>;
}

/**
 * Moves an old-layout project to the new layout (PL-R5). A path whose target already
 * exists is left where it was, so nothing is overwritten. `changed` says whether it moved anything.
 */
export function migrateLayout<P extends Layoutable>(p: P): { project: P; changed: boolean } {
  const files: Record<string, string> = {};
  let changed = false;
  for (const [path, text] of Object.entries(p.files)) {
    const to = migratedPath(path);
    if (to && p.files[to] === undefined && files[to] === undefined) {
      files[to] = text;
      changed = true;
    } else files[path] = text;
  }
  if (!changed) return { project: p, changed: false };
  // The empty `src` folder of a blank project goes with the layout it belonged to.
  const stillUsed = Object.keys(files).some((f) => f.startsWith("src/"));
  const folders = p.folders.filter((f) => stillUsed || (f !== "src" && !f.startsWith("src/")));
  return { project: { ...p, files, folders }, changed: true };
}

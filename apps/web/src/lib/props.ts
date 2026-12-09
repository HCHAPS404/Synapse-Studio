// Props of the 3D lab bench (spec lab-bench B-R13): an editable item with no pins that
// stands for something seen in real life (a box, a bottle, a pallet). Its shape and size
// are kept in `sources/system.props.json`; its position is in `system.bench.json` with
// the other items. Props are not parts, so the diagram and the simulator never see them.
import { PROPS } from "@/lib/layout";
import type { Half } from "@/lib/bench";

export { PROPS };

export type PropShape = "box" | "cylinder" | "sphere";
export const PROP_SHAPES: PropShape[] = ["box", "cylinder", "sphere"];

/** Smallest and largest dimension, in millimetres. */
export const PROP_MIN = 5;
export const PROP_MAX = 200;

/** A prop: sizes in whole millimetres. A cylinder has `d = w` (its diameter), a sphere `d = h = w`. */
export interface Prop {
  id: string;
  shape: PropShape;
  /** Width (box) or diameter (cylinder, sphere). */
  w: number;
  /** Depth (box). */
  d: number;
  /** Height (box, cylinder). */
  h: number;
}

export interface PropsFile {
  version: 1;
  props: Prop[];
}

const DEFAULT_SIZE: Record<PropShape, [number, number, number]> = {
  box: [60, 60, 60],
  cylinder: [50, 50, 80],
  sphere: [50, 50, 50],
};

const clampMm = (v: unknown, fallback: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.min(PROP_MAX, Math.max(PROP_MIN, n));
};

/** Applies the rules of each shape: a cylinder is round, a sphere is as tall as it is wide. */
export function normalizeProp(p: Prop): Prop {
  const w = clampMm(p.w, 60);
  if (p.shape === "sphere") return { id: p.id, shape: "sphere", w, d: w, h: w };
  if (p.shape === "cylinder") return { id: p.id, shape: "cylinder", w, d: w, h: clampMm(p.h, 80) };
  return { id: p.id, shape: "box", w, d: clampMm(p.d, w), h: clampMm(p.h, w) };
}

const isShape = (s: unknown): s is PropShape => s === "box" || s === "cylinder" || s === "sphere";

export function parseProps(text: string | undefined): PropsFile {
  try {
    const raw = JSON.parse(text ?? "") as { props?: Partial<Prop>[] };
    const seen = new Set<string>();
    const props: Prop[] = [];
    for (const p of raw.props ?? []) {
      if (typeof p?.id !== "string" || !p.id || seen.has(p.id) || !isShape(p.shape)) continue;
      seen.add(p.id);
      props.push(normalizeProp({ id: p.id, shape: p.shape, w: p.w as number, d: p.d as number, h: p.h as number }));
    }
    return { version: 1, props };
  } catch {
    return { version: 1, props: [] };
  }
}

/** Canonical text: props in id order. */
export function propsText(f: PropsFile): string {
  const props = [...f.props].sort((a, b) => a.id.localeCompare(b.id)).map(normalizeProp);
  return `${JSON.stringify({ version: 1, props }, null, 2)}\n`;
}

/** A new prop of `shape` with a default size; its id is the shape name, numbered when taken. */
export function addProp(f: PropsFile, shape: PropShape, taken: string[]): PropsFile {
  let id: string = shape;
  for (let i = 2; taken.includes(id); i++) id = `${shape}${i}`;
  const [w, d, h] = DEFAULT_SIZE[shape];
  return { ...f, props: [...f.props, { id, shape, w, d, h }] };
}

/** Changes the shape or a dimension of one prop; the result obeys the rules of its shape. */
export function updateProp(f: PropsFile, id: string, patch: Partial<Omit<Prop, "id">>): PropsFile {
  return { ...f, props: f.props.map((p) => (p.id === id ? normalizeProp({ ...p, ...patch }) : p)) };
}

export function removeProp(f: PropsFile, id: string): PropsFile {
  return { ...f, props: f.props.filter((p) => p.id !== id) };
}

/** Half extents (x, z) of the footprint in metres, at rotation 0. */
export function propHalf(p: Prop): Half {
  return [p.w / 2000, p.d / 2000];
}

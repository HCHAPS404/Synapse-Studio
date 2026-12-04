// Lab hints of a scene's signals (`signals[].ui` in .scene.json, engine spec M-R17):
// which signals are inputs the user drives (switch or slider) and how readings show.
// Read from the scene text the lab already has; the engine ignores these hints.

export interface SignalUi {
  input?: boolean;
  label?: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  scale?: number;
}

export interface SignalSpec {
  name: string;
  kind: "bool" | "int" | "real";
  ui?: SignalUi;
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** Declared signals of a scene, with their hints; malformed entries are skipped. */
export function sceneSignals(text: string | null): SignalSpec[] {
  if (!text) return [];
  try {
    const scene = JSON.parse(text) as { signals?: unknown };
    if (!Array.isArray(scene.signals)) return [];
    const out: SignalSpec[] = [];
    for (const s of scene.signals as Record<string, unknown>[]) {
      if (typeof s?.name !== "string" || (s.kind !== "bool" && s.kind !== "int" && s.kind !== "real")) continue;
      const u = s.ui && typeof s.ui === "object" ? (s.ui as Record<string, unknown>) : null;
      out.push({
        name: s.name,
        kind: s.kind,
        ui: u
          ? {
              input: u.input === true,
              label: typeof u.label === "string" ? u.label : undefined,
              unit: typeof u.unit === "string" ? u.unit : undefined,
              min: num(u.min),
              max: num(u.max),
              step: num(u.step),
              scale: num(u.scale),
            }
          : undefined,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** A value as the lab shows it: scaled, rounded to the slider step or 3 significant digits, with its unit. */
export function formatValue(v: boolean | number | null, ui?: SignalUi): string {
  if (v === null) return "?";
  if (typeof v === "boolean") return v ? "1" : "0";
  const x = v * (ui?.scale ?? 1);
  const step = ui?.step !== undefined ? ui.step * (ui.scale ?? 1) : undefined;
  const digits = step !== undefined ? Math.max(0, Math.min(3, -Math.floor(Math.log10(step) + 1e-9))) : Math.abs(x) >= 100 || Number.isInteger(x) ? 0 : Math.abs(x) >= 10 ? 1 : 2;
  const text = x.toFixed(digits);
  return ui?.unit ? `${text} ${ui.unit}` : text;
}

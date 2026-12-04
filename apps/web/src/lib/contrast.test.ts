// DS-R1: text and control-border contrast of the palette, read from the token files.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Rgba = [number, number, number, number];

function tokens(mode: "dark" | "light"): Map<string, Rgba> {
  const url = new URL(`../../design/tokens/${mode}.tokens.json`, import.meta.url);
  const out = new Map<string, Rgba>();
  const walk = (node: Record<string, unknown>, path: string[]) => {
    for (const [k, v] of Object.entries(node)) {
      if (k.startsWith("$") || typeof v !== "object" || v === null) continue;
      const t = v as { $type?: string; $value?: { components: number[]; alpha: number } };
      if (t.$type === "color" && t.$value) {
        const [r = 0, g = 0, b = 0] = t.$value.components;
        out.set([...path, k].join("-"), [r, g, b, t.$value.alpha]);
      } else walk(v as Record<string, unknown>, [...path, k]);
    }
  };
  walk(JSON.parse(readFileSync(url, "utf8")) as Record<string, unknown>, []);
  return out;
}

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: Rgba) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

/** Composites a translucent colour over an opaque one. */
function over([r, g, b, a]: Rgba, [br, bg, bb]: Rgba): Rgba {
  return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a), 1];
}

function contrast(fg: Rgba, bg: Rgba): number {
  const [hi, lo] = [luminance(over(fg, bg)), luminance(bg)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const SURFACES = ["color-bg-app", "color-bg-panel", "color-bg-raised", "color-bg-overlay", "color-bg-hover"];
const TEXT = ["color-text-primary", "color-text-secondary", "color-text-tertiary", "color-accent-default"];
const STATUS = ["color-status-success", "color-status-warning", "color-status-error", "color-status-info"];

describe.each(["dark", "light"] as const)("%s palette", (mode) => {
  const t = tokens(mode);
  const get = (name: string): Rgba => {
    const v = t.get(name);
    if (!v) throw new Error(`missing token ${name}`);
    return v;
  };

  it.each(TEXT.flatMap((fg) => SURFACES.map((bg) => [fg, bg])))("%s on %s is at least 4.5:1", (fg, bg) => {
    expect(contrast(get(fg), get(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(STATUS.flatMap((fg) => ["color-bg-panel", "color-bg-raised"].map((bg) => [fg, bg])))(
    "%s on %s is at least 4.5:1",
    (fg, bg) => {
      expect(contrast(get(fg), get(bg))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(["color-accent-default", "color-accent-hover", "color-accent-pressed"])("on-accent text on %s is at least 4.5:1", (bg) => {
    expect(contrast(get("color-text-on-accent"), get(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it("accent text on the accent-subtle selection is at least 4.5:1", () => {
    const selection = over(get("color-accent-subtle"), get("color-bg-panel"));
    expect(contrast(get("color-accent-default"), selection)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["color-bg-app", "color-bg-panel", "color-bg-raised", "color-bg-inset"])("control border on %s is at least 3:1", (bg) => {
    expect(contrast(get("color-border-default"), get(bg))).toBeGreaterThanOrEqual(3);
  });
});

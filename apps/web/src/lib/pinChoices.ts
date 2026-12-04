// Pin choices of the pin configurator (W11): what each pin is used for and its signal
// name. Projects store them in `src/<device>.pins.json`; scratch mode in this browser.

export interface PinChoices {
  version: 1;
  /** Board the choices belong to (scratch mode). */
  board?: string;
  assigned: Record<string, string>;
  names: Record<string, string>;
}

export const EMPTY_PINS: PinChoices = { version: 1, assigned: {}, names: {} };

const isRecord = (v: unknown): v is Record<string, string> =>
  typeof v === "object" && v !== null && Object.values(v).every((x) => typeof x === "string");

export function parsePinChoices(text: string | undefined): PinChoices {
  try {
    const p = JSON.parse(text ?? "") as Partial<PinChoices>;
    return {
      version: 1,
      assigned: isRecord(p.assigned) ? p.assigned : {},
      names: isRecord(p.names) ? Object.fromEntries(Object.entries(p.names).filter(([, v]) => v !== "")) : {},
    };
  } catch {
    return EMPTY_PINS;
  }
}

/** Canonical text: sorted keys and empty names dropped, so diffs stay small. */
export function pinChoicesText(p: PinChoices): string {
  const sort = (r: Record<string, string>) =>
    Object.fromEntries(Object.entries(r).filter(([, v]) => v !== "").sort(([a], [b]) => a.localeCompare(b)));
  return `${JSON.stringify({ version: 1, assigned: sort(p.assigned), names: sort(p.names) }, null, 2)}\n`;
}

const key = (board: string) => `synapse.pins.${board}`;

export function readScratchPins(board: string): PinChoices {
  if (typeof window === "undefined") return { ...EMPTY_PINS, board };
  try {
    return { ...parsePinChoices(window.localStorage.getItem(key(board)) ?? undefined), board };
  } catch {
    return { ...EMPTY_PINS, board };
  }
}

export function writeScratchPins(p: PinChoices): void {
  if (!p.board) return;
  try {
    window.localStorage.setItem(key(p.board), pinChoicesText(p));
  } catch {
    // Private mode: the choices last for this page only.
  }
}

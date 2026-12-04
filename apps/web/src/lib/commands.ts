// Command registry for the command palette (spec web-design-system DS-R5, design D-3).
// Pages register their commands while mounted; the palette reads the union.
import { useEffect, useSyncExternalStore } from "react";
import type { IconName } from "@/components/Icon";

export interface Command {
  id: string;
  title: string;
  /** Group heading in the palette, e.g. "Go to", "Editor". */
  group: string;
  /** Extra words that also match (synonyms, the other locale's word…). */
  keywords?: string;
  shortcut?: string;
  icon?: IconName;
  run: () => void;
}

const registry = new Map<string, Command[]>();
const listeners = new Set<() => void>();
let snapshot: Command[] = [];
const EMPTY: Command[] = [];

function emit() {
  snapshot = [...registry.values()].flat();
  for (const l of listeners) l();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** Registers `commands` under `owner` while the calling component is mounted. */
export function useCommands(owner: string, commands: Command[]): void {
  useEffect(() => {
    registry.set(owner, commands);
    emit();
    return () => {
      registry.delete(owner);
      emit();
    };
  }, [owner, commands]);
}

/** Every registered command, in registration order. */
export function useRegisteredCommands(): Command[] {
  return useSyncExternalStore(subscribe, () => snapshot, () => EMPTY);
}

const PALETTE_EVENT = "synapse:palette";

export function openPalette(): void {
  window.dispatchEvent(new Event(PALETTE_EVENT));
}

export function onOpenPalette(handler: () => void): () => void {
  window.addEventListener(PALETTE_EVENT, handler);
  return () => window.removeEventListener(PALETTE_EVENT, handler);
}

/**
 * Score of `query` as a subsequence of `text` (both lower case), or `null` when it does
 * not match. Higher is better: matches at the start, at word starts and in contiguous
 * runs score more. The score itself may be negative.
 */
export function subsequenceScore(query: string, text: string): number | null {
  if (query === "") return 0;
  let score = 0;
  let at = 0;
  let prev = -2;
  for (const ch of query) {
    const i = text.indexOf(ch, at);
    if (i < 0) return null;
    const wordStart = i === 0 || /[\s\-_/.()]/.test(text[i - 1] ?? "");
    score += 1;
    if (i === 0) score += 6;
    else if (wordStart) score += 4;
    if (i === prev + 1) score += 3;
    else score -= Math.min(i - at, 6) * 0.25;
    prev = i;
    at = i + 1;
  }
  // Shorter titles win among equal matches.
  return score - text.length * 0.01;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Everything a query may match: title, group and keywords, lower case, no spaces. */
export function haystack(c: Pick<Command, "title" | "group" | "keywords">): string {
  return norm(`${c.title} ${c.group} ${c.keywords ?? ""}`).replace(/ /g, "");
}

/** Commands matching `query`, best first; the empty query keeps the registry order. */
export function rankCommands(query: string, commands: Command[]): Command[] {
  const q = norm(query).replace(/ /g, "");
  if (q === "") return commands;
  const scored: { c: Command; s: number; i: number }[] = [];
  commands.forEach((c, i) => {
    // A match in the title ranks above one that needs the group or the keywords.
    const title = subsequenceScore(q, norm(c.title).replace(/ /g, ""));
    if (title !== null) {
      scored.push({ c, s: title + 1000, i });
      return;
    }
    const rest = subsequenceScore(q, haystack(c));
    if (rest !== null) scored.push({ c, s: rest, i });
  });
  return scored.sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.c);
}

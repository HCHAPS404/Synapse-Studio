// Reads a design token (CSS variable from src/styles/tokens.css) for code that cannot
// use CSS, such as Three.js materials. Falls back during server rendering.
import { useSyncExternalStore } from "react";

/** `tokenColor("color-signal-on", "#009e73")` -> the value for the current theme. */
export function tokenColor(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  return v || fallback;
}

function subscribeTheme(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}

/** A token that follows the dark/light switch (for Three.js scene colours). */
export function useTokenColor(name: string, fallback: string): string {
  return useSyncExternalStore(
    subscribeTheme,
    () => tokenColor(name, fallback),
    () => fallback,
  );
}

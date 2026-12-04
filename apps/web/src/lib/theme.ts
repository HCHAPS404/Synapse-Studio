// Dark (default) / light theme on `<html data-theme>`, remembered in this browser.
// The root layout applies the saved value before the first paint.
import { useSyncExternalStore } from "react";

export type Theme = "dark" | "light";
const KEY = "synapse.theme";

function subscribe(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}

const read = (): Theme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Private mode: the switch lasts for this page only.
  }
}

export function toggleTheme(): void {
  setTheme(read() === "dark" ? "light" : "dark");
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, read, () => "dark");
}

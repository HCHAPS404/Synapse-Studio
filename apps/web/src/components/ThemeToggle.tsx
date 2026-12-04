"use client";

// Dark (default) / light theme switch, remembered in this browser.
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

const KEY = "synapse.theme";

function subscribe(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}

const read = () => document.documentElement.dataset.theme ?? "dark";

export function ThemeToggle({ className }: { className?: string }) {
  const t = useTranslations("theme");
  const theme = useSyncExternalStore(subscribe, read, () => "dark");
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      className={className ?? "btn-ghost"}
      onClick={() => {
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem(KEY, next);
        } catch {
          // Private mode: the switch lasts for this page only.
        }
      }}
      aria-label={t(next)}
      title={t(next)}
    >
      {theme === "dark" ? "☀" : "☾"} {t(next)}
    </button>
  );
}

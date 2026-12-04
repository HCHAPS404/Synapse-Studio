"use client";

// Pin configurator (W-R3 v2). Click a pin (on Martin's pinout diagram, or in the pin grid
// for boards without a model) to see what it can do; pick a use and a name, and the pin
// goes into the program as an `io` line. Clicking only selects: nothing is assigned by a
// stray click. Uses are drawn on the diagram with a letter, not by colour alone.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useTranslations } from "next-intl";
import { loadPinoutSvg } from "@/lib/models";
import { functionKey } from "@/lib/targets";
import type { IoRole } from "@/lib/pinRoles";
import { matches, PinInspector, PinToolbar, UsedPins, letterOf, UseText, type CfgPin, type Filter, type PinUse } from "./PinParts";
import styles from "./pins.module.css";

const SVG_NS = "http://www.w3.org/2000/svg";

export interface PinConfiguratorProps {
  /** Pinout diagram of the board model; without it the pins are shown as a grid. */
  svgUrl?: string;
  title: string;
  pins: CfgPin[];
  usage: Record<string, PinUse>;
  conflicts: Set<string>;
  partnersOf: (key: string) => string[];
  takenNamesFor: (key: string) => string[];
  selected: string | null;
  onSelect: (key: string | null) => void;
  chip: string;
  fpga: boolean;
  file: string;
  details: boolean;
  onApply: (key: string, role: IoRole, name: string) => void;
  onReserve: (key: string, fn: string) => void;
  onRemove: (key: string) => void;
}

export function PinConfigurator(props: PinConfiguratorProps) {
  const { pins, usage, conflicts, selected, onSelect } = props;
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const shown = useMemo(() => new Set(pins.filter((p) => matches(p, filter, query)).map((p) => p.key)), [pins, filter, query]);
  const pin = pins.find((p) => p.key === selected) ?? null;
  const usedCount = pins.filter((p) => usage[p.key]).length;

  return (
    <div className={styles.configurator}>
      <PinToolbar
        pins={pins}
        filter={filter}
        onFilter={setFilter}
        query={query}
        onQuery={setQuery}
        onFind={() => {
          const first = pins.find((p) => shown.has(p.key) && p.functions.length > 0) ?? pins.find((p) => shown.has(p.key));
          if (first) onSelect(first.key);
        }}
        used={usedCount}
        conflicts={conflicts.size}
      />
      <div className={styles.body}>
        <div className={styles.canvas}>
          {props.svgUrl ? (
            <Diagram {...props} svgUrl={props.svgUrl} shown={shown} />
          ) : (
            <Grid pins={pins} usage={usage} conflicts={conflicts} selected={selected} onSelect={onSelect} shown={shown} details={props.details} />
          )}
        </div>
        <aside className={styles.side} aria-live="polite">
          <PinInspector
            key={`${pin?.key ?? ""}|${pin && usage[pin.key] ? JSON.stringify(usage[pin.key]) : ""}`}
            pin={pin}
            use={pin ? (usage[pin.key] ?? null) : null}
            takenNames={pin ? props.takenNamesFor(pin.key) : []}
            chip={props.chip}
            fpga={props.fpga}
            file={props.file}
            details={props.details}
            partners={pin && conflicts.has(pin.key) ? props.partnersOf(pin.key) : []}
            onApply={(role, name) => pin && props.onApply(pin.key, role, name)}
            onReserve={(fn) => pin && props.onReserve(pin.key, fn)}
            onRemove={() => pin && props.onRemove(pin.key)}
          />
          <UsedPins pins={pins} usage={usage} conflicts={conflicts} selected={selected} onSelect={onSelect} />
        </aside>
      </div>
    </div>
  );
}

function Diagram({
  svgUrl,
  title,
  pins,
  usage,
  conflicts,
  selected,
  onSelect,
  shown,
}: PinConfiguratorProps & { svgUrl: string; shown: Set<string> }) {
  const t = useTranslations("ide.pins");
  const [svg, setSvg] = useState<{ url: string; text: string | null } | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const byId = useMemo(() => new Map(pins.map((p) => [p.id, p])), [pins]);

  useEffect(() => {
    let alive = true;
    void loadPinoutSvg(svgUrl).then((text) => {
      if (alive) setSvg({ url: svgUrl, text });
    });
    return () => {
      alive = false;
    };
  }, [svgUrl]);
  const markup = svg?.url === svgUrl ? svg.text : null;

  // State of every pin as classes on Martin's SVG, plus a letter tag for each used pin.
  useEffect(() => {
    const root = host.current;
    if (!root || !markup) return;
    root.querySelectorAll<SVGGElement>("g.pin[data-pin]").forEach((g) => {
      const p = byId.get(g.dataset.pin ?? "");
      if (!p) return;
      const use = usage[p.key];
      g.classList.toggle("sel", p.key === selected);
      g.classList.toggle("conflict", conflicts.has(p.key));
      g.classList.toggle("used", !!use);
      g.classList.toggle("dim", !shown.has(p.key));
      g.setAttribute("role", "button");
      g.setAttribute("aria-pressed", String(p.key === selected));
      g.setAttribute(
        "aria-label",
        [p.label, use ? (use.kind === "bus" ? t("reserved") : use.name) : null, conflicts.has(p.key) ? t("conflictShort") : null]
          .filter(Boolean)
          .join(", "),
      );
      g.querySelector(":scope > g.use-tag")?.remove();
      const hit = g.querySelector<SVGCircleElement>("circle.hit");
      if (use && hit) {
        const cx = hit.getAttribute("cx") ?? "0";
        const cy = Number(hit.getAttribute("cy") ?? "0");
        const tag = document.createElementNS(SVG_NS, "g");
        tag.setAttribute("class", "use-tag");
        tag.setAttribute("aria-hidden", "true");
        const c = document.createElementNS(SVG_NS, "circle");
        c.setAttribute("cx", cx);
        c.setAttribute("cy", String(cy));
        c.setAttribute("r", "9.5");
        const tx = document.createElementNS(SVG_NS, "text");
        tx.setAttribute("x", cx);
        tx.setAttribute("y", String(cy + 4.2));
        tx.textContent = conflicts.has(p.key) ? "!" : letterOf(use);
        tag.append(c, tx);
        g.append(tag);
      }
    });
  }, [markup, byId, usage, selected, conflicts, shown, t]);

  const pinOf = (target: EventTarget | null) => {
    const el = target instanceof Element ? target : null;
    const g = el?.closest<SVGGElement>("g.pin[data-pin]");
    return { g, pin: g ? byId.get(g.dataset.pin ?? "") : undefined };
  };
  // Clicking a pin, its lead or any of its labels only selects it.
  const onClick = (e: MouseEvent) => {
    const { pin } = pinOf(e.target);
    if (pin) onSelect(pin.key);
  };
  const onKey = (e: KeyboardEvent) => {
    const { g, pin } = pinOf(e.target);
    if (!g || !pin) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(pin.key);
      return;
    }
    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...(host.current?.querySelectorAll<SVGGElement>("g.pin[data-pin]") ?? [])];
    const next = all[(all.indexOf(g) + step + all.length) % all.length];
    next?.focus();
    const np = next ? byId.get(next.dataset.pin ?? "") : undefined;
    if (np) onSelect(np.key);
  };

  return (
    <div
      ref={host}
      className={styles.svg}
      role="group"
      aria-label={t("diagram", { board: title })}
      onClick={onClick}
      onKeyDown={onKey}
      // Our own build output: Martin's SVG with scripts and handlers removed (build-models.mjs).
      dangerouslySetInnerHTML={markup ? { __html: markup } : undefined}
    >
      {markup ? undefined : <p className={styles.note}>{svg ? t("diagramMissing") : t("loading")}</p>}
    </div>
  );
}

/** Boards without a model: every pin as a button, grouped by what it can do. */
function Grid({
  pins,
  usage,
  conflicts,
  selected,
  onSelect,
  shown,
  details,
}: {
  pins: CfgPin[];
  usage: Record<string, PinUse>;
  conflicts: Set<string>;
  selected: string | null;
  onSelect: (key: string) => void;
  shown: Set<string>;
  details: boolean;
}) {
  const t = useTranslations("ide.pins");
  const groups: { id: "io" | "bus" | "fixed"; pins: CfgPin[] }[] = [
    { id: "io", pins: pins.filter((p) => p.functions.some((f) => f === "gpio" || f.startsWith("adc"))) },
    { id: "bus", pins: pins.filter((p) => p.functions.length > 0 && !p.functions.some((f) => f === "gpio" || f.startsWith("adc"))) },
    { id: "fixed", pins: pins.filter((p) => p.functions.length === 0) },
  ];
  return (
    <div className={styles.grid}>
      {groups.map(
        (g) =>
          g.pins.some((p) => shown.has(p.key)) && (
            <section key={g.id}>
              <h3 className={styles.sectionTitle}>{t(`group.${g.id}`)}</h3>
              <ul>
                {g.pins
                  .filter((p) => shown.has(p.key))
                  .map((p) => {
                    const use = usage[p.key];
                    const caps = [...new Set(p.functions.map(functionKey))].filter((k) => k !== "other" && k !== "reserved");
                    return (
                      <li key={p.key}>
                        <button
                          type="button"
                          className={styles.pinButton}
                          aria-pressed={p.key === selected}
                          data-used={!!use}
                          data-conflict={conflicts.has(p.key)}
                          onClick={() => onSelect(p.key)}
                        >
                          <span className={`mono ${styles.pinButtonLabel}`}>
                            {p.label}
                            {details && p.chipPin && p.chipPin !== p.label && <span> · {p.chipPin}</span>}
                          </span>
                          {use ? (
                            <span className={styles.pinButtonUse}>
                              <span className={styles.letter}>{conflicts.has(p.key) ? "!" : letterOf(use)}</span>
                              <span className="mono">{use.kind === "bus" ? "" : use.name}</span>
                              <span className={styles.pinButtonRole}>
                                <UseText use={use} />
                              </span>
                            </span>
                          ) : (
                            <span className={styles.pinButtonCaps}>{caps.map((k) => t(`cap.${k}`)).join(" · ") || "—"}</span>
                          )}
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </section>
          ),
      )}
    </div>
  );
}

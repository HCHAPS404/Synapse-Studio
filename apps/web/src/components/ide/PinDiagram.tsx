"use client";

// Pin configurator on Martin's pinout diagram (W-R3): the board picture with every pin
// and its function labels, as in the model folders. Click a pin to select it, or one of
// its function labels to assign that function; the side panel shows the pin's names,
// "Use as" choices and signal name. Choices and conflicts are the same as the table view.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useTranslations } from "next-intl";
import { functionKey } from "@/lib/targets";
import { loadPinoutSvg, type DiagramPin } from "@/lib/models";
import styles from "./ide.module.css";

const RESERVED = new Set(["xtal", "reset"]);
/** Highlight bar: function prefix -> short label (bus names are not translated). */
const FILTERS: [string, string][] = [
  ["gpio", "GPIO"],
  ["pwm", "PWM"],
  ["adc", "ADC"],
  ["uart", "UART"],
  ["spi", "SPI"],
  ["i2c", "I²C"],
  ["int", "INT"],
];
const FILTER_KEY: Record<string, string> = { uart: "serial", int: "interrupt" };

export function PinDiagram({
  svgUrl,
  title,
  pins,
  selected,
  onSelect,
  assigned,
  onAssign,
  names,
  onName,
  conflicts,
  details,
}: {
  svgUrl: string;
  title: string;
  pins: DiagramPin[];
  /** Key of the selected pin (see `DiagramPin.key`). */
  selected: string | null;
  onSelect: (key: string) => void;
  assigned: Record<string, string>;
  onAssign: (key: string, fn: string | null) => void;
  names: Record<string, string>;
  onName: (key: string, name: string) => void;
  conflicts: Set<string>;
  details: boolean;
}) {
  const t = useTranslations("ide.pins");
  const [svg, setSvg] = useState<{ url: string; text: string | null } | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const byId = useMemo(() => new Map(pins.map((p) => [p.id, p])), [pins]);
  const byKey = useMemo(() => new Map(pins.map((p) => [p.key, p])), [pins]);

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

  // Selection, conflicts, highlight and assigned labels are classes of Martin's SVG.
  useEffect(() => {
    const root = host.current;
    if (!root || !markup) return;
    root.querySelectorAll<SVGGElement>("g.pin[data-pin]").forEach((g) => {
      const p = byId.get(g.dataset.pin ?? "");
      if (!p) return;
      const fn = assigned[p.key];
      g.classList.toggle("sel", p.key === selected);
      g.classList.toggle("conflict", conflicts.has(p.key));
      g.classList.toggle("dim", !!filter && !p.functions.some((f) => f.startsWith(filter)));
      g.setAttribute("aria-label", `${p.label}${fn ? `, ${fn}` : ""}`);
      g.setAttribute("role", "button");
      g.setAttribute("aria-pressed", String(p.key === selected));
      g.querySelectorAll<SVGGElement>("g.chip").forEach((c) => {
        c.classList.toggle("assigned", !!fn && c.dataset.fn === fn);
      });
    });
  }, [markup, byId, assigned, selected, conflicts, filter]);

  const pinAt = (target: EventTarget | null) => {
    const el = target instanceof Element ? target : null;
    const g = el?.closest<SVGGElement>("g.pin[data-pin]");
    return { g, pin: g ? byId.get(g.dataset.pin ?? "") : undefined, chip: el?.closest<SVGGElement>("g.chip") };
  };
  const onClick = (e: MouseEvent) => {
    const { pin, chip } = pinAt(e.target);
    if (!pin) return;
    onSelect(pin.key);
    const fn = chip?.dataset.fn;
    if (fn && pin.functions.includes(fn) && !isReservedPin(pin)) onAssign(pin.key, fn);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const { pin } = pinAt(e.target);
    if (!pin) return;
    e.preventDefault();
    onSelect(pin.key);
  };

  const fnLabel = (p: DiagramPin, f: string) => {
    if (details) return f;
    const key = functionKey(f);
    const same = p.functions.filter((g) => functionKey(g) === key).length > 1;
    return same ? `${t(`fn.${key}`)} (${f})` : t(`fn.${key}`);
  };
  const pin = selected ? byKey.get(selected) : undefined;
  const assignedKeys = Object.keys(assigned).filter((k) => byKey.has(k));
  const assignable = pins.filter((p) => p.functions.length > 0 && !isReservedPin(p)).length;

  return (
    <div className={styles.pinDiagram}>
      <div className={styles.pinBar} role="toolbar" aria-label={t("highlight")}>
        <span className={styles.muted}>{t("highlight")}</span>
        {FILTERS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            title={t(`fn.${FILTER_KEY[k] ?? k}`)}
            onClick={() => setFilter((f) => (f === k ? null : k))}
          >
            {label}
          </button>
        ))}
        <span className={styles.muted} style={{ marginLeft: "auto" }}>
          {t("summary", { assigned: assignedKeys.length, total: assignable, conflicts: conflicts.size })}
        </span>
      </div>
      <div className={styles.pinBody}>
        <div
          ref={host}
          className={styles.pinSvg}
          role="group"
          aria-label={t("diagram", { board: title })}
          onClick={onClick}
          onKeyDown={onKey}
          // Our own build output: Martin's SVG with scripts and handlers removed (build-models.mjs).
          dangerouslySetInnerHTML={markup ? { __html: markup } : undefined}
        >
          {markup ? undefined : <p className={styles.muted}>{svg ? t("diagramMissing") : t("loading")}</p>}
        </div>
        <aside className={styles.pinSide} aria-live="polite">
          {!pin && <p className={styles.muted}>{t("hint")}</p>}
          {pin && (
            <>
              <h3 className={styles.pinTitle}>{pin.label}</h3>
              <p className={styles.muted}>
                {[
                  details ? pin.chipPin : null,
                  pin.aliasOf ? t("sameAs", { pin: byId.get(pin.aliasOf)?.label ?? pin.aliasOf }) : null,
                  ...(pin.names ?? []).filter((n) => n !== pin.label),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {pin.functions.length === 0 && <p className={styles.muted}>{t("notAssignable")}</p>}
              {isReservedPin(pin) && <p className={styles.muted}>{t("reservedHint")}</p>}
              {pin.functions.length > 0 && !isReservedPin(pin) && (
                <>
                  <fieldset className={styles.pinUse}>
                    <legend>{t("use")}</legend>
                    {["", ...pin.functions].map((f) => (
                      <label key={f || "none"}>
                        <input
                          type="radio"
                          name={`use-${pin.key}`}
                          checked={(assigned[pin.key] ?? "") === f}
                          onChange={() => onAssign(pin.key, f || null)}
                        />{" "}
                        {f ? fnLabel(pin, f) : t("unused")}
                      </label>
                    ))}
                  </fieldset>
                  <label className={styles.pinName}>
                    {t("name")}
                    <input
                      value={names[pin.key] ?? ""}
                      placeholder={t("namePlaceholder")}
                      onChange={(e) => onName(pin.key, e.target.value)}
                    />
                  </label>
                  {conflicts.has(pin.key) && (
                    <p role="alert" className={styles.pinWarn}>
                      ⚠ {t("conflict")}
                    </p>
                  )}
                </>
              )}
            </>
          )}
          <h4 className={styles.pinListTitle}>{t("assignedList")}</h4>
          {assignedKeys.length === 0 ? (
            <p className={styles.muted}>{t("noneAssigned")}</p>
          ) : (
            <table className={styles.table}>
              <tbody>
                {assignedKeys.map((k) => {
                  const p = byKey.get(k) as DiagramPin;
                  const fn = assigned[k] as string;
                  return (
                    <tr
                      key={k}
                      aria-selected={k === selected}
                      className={conflicts.has(k) ? styles.conflict : undefined}
                      onClick={() => onSelect(k)}
                    >
                      <td>
                        <strong>{p.label}</strong>
                      </td>
                      <td>{fnLabel(p, fn)}</td>
                      <td>{names[k] ?? ""}</td>
                      <td>
                        <button
                          type="button"
                          aria-label={`${t("remove")} ${p.label}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onAssign(k, null);
                          }}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </aside>
      </div>
    </div>
  );
}

function isReservedPin(p: DiagramPin): boolean {
  return p.functions.length > 0 && p.functions.every((f) => RESERVED.has(f));
}

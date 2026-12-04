"use client";

// Pin configurator (W-R3): every header pin with its chip pin and functions; choose
// what each pin is used for and give it a signal name. A peripheral function used on
// two pins is a conflict; crystal and reset pins are reserved.
import { useTranslations } from "next-intl";
import { functionKey, type BoardPin } from "@/lib/targets";
import styles from "./ide.module.css";

const RESERVED = new Set(["xtal", "reset"]);

export function isReserved(pin: BoardPin): boolean {
  return pin.functions.length > 0 && pin.functions.every((f) => RESERVED.has(f));
}

export function PinView({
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
  /** Show chip pins and raw function names (technical details). */
  details: boolean;
  pins: BoardPin[];
  selected: string | null;
  onSelect: (label: string) => void;
  assigned: Record<string, string>;
  onAssign: (label: string, fn: string | null) => void;
  names: Record<string, string>;
  onName: (label: string, name: string) => void;
  conflicts: Set<string>;
}) {
  const t = useTranslations("ide.pins");
  // Plain-language name of a function; the raw name is added when two would look alike.
  const label = (p: BoardPin, f: string) => {
    if (details) return f;
    const key = functionKey(f);
    const same = p.functions.filter((g) => functionKey(g) === key).length > 1;
    return same ? `${t(`fn.${key}`)} (${f})` : t(`fn.${key}`);
  };
  return (
    <div style={{ padding: 8 }}>
      <p className={styles.muted}>
        {t("summary", {
          assigned: Object.keys(assigned).length,
          total: pins.length,
          conflicts: conflicts.size,
        })}
      </p>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>{t("label")}</th>
            {details && <th>{t("chipPin")}</th>}
            {details && <th>{t("functions")}</th>}
            <th>{t("use")}</th>
            <th>{t("name")}</th>
          </tr>
        </thead>
        <tbody>
          {pins.map((p) => {
            const reserved = isReserved(p);
            const conflict = conflicts.has(p.label);
            return (
              <tr
                key={p.label}
                aria-selected={selected === p.label}
                className={conflict ? styles.conflict : undefined}
                onClick={() => onSelect(p.label)}
              >
                <td>
                  <strong>{p.label}</strong>
                </td>
                {details && <td>{p.chipPin}</td>}
                {details && (
                  <td>
                    {p.functions.map((f) => (
                      <span key={f} className={styles.fn}>
                        {f}
                      </span>
                    ))}
                  </td>
                )}
                <td>
                  {reserved ? (
                    <span className={styles.muted} title={t("reservedHint")}>
                      {t("reserved")}
                    </span>
                  ) : (
                    <select
                      aria-label={`${t("use")} ${p.label}`}
                      value={assigned[p.label] ?? ""}
                      onChange={(e) => onAssign(p.label, e.target.value || null)}
                    >
                      <option value="">{t("unused")}</option>
                      {p.functions.map((f) => (
                        <option key={f} value={f}>
                          {label(p, f)}
                        </option>
                      ))}
                    </select>
                  )}
                  {conflict && (
                    <span role="img" aria-label={t("conflict")} title={t("conflict")}>
                      {" "}
                      ⚠
                    </span>
                  )}
                </td>
                <td>
                  <input
                    aria-label={`${t("name")} ${p.label}`}
                    value={names[p.label] ?? ""}
                    disabled={reserved}
                    onChange={(e) => onName(p.label, e.target.value)}
                    style={{ width: 120 }}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

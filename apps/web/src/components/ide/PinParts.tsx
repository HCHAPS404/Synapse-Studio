"use client";

// Shared parts of the pin configurator (W-R3 v2): the toolbar (show / find), the pin
// inspector (what the pin can do, use it, name it, the line it puts in the program) and
// the list of used pins. The diagram view and the grid view both use them.
import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@/components/Icon";
import { Alert, Badge, Button, Segmented, TextField } from "@/components/ui";
import { functionKey } from "@/lib/targets";
import { ioText, ioType, nameProblem, rolesFor, suggestName, type IoRole, type Role, type RoleId } from "@/lib/pinRoles";
import styles from "./pins.module.css";

/** A pin as the configurator shows it (from the pinout diagram or the board table). */
export interface CfgPin {
  /** Selection and storage key (the label, or the id when labels repeat). */
  key: string;
  /** `data-pin` id in the diagram. */
  id: string;
  label: string;
  /** The label to write after `@` in an `io` line; null when code cannot use it. */
  ioPin: string | null;
  chipPin: string | null;
  functions: string[];
  /** power, gnd, nc, control… (diagram only). */
  kind?: string;
  /** Label of the pin this one duplicates (SDA = A4). */
  aliasOf?: string;
  names?: string[];
}

/** How a pin is used: by an `io` line, an HDL port, or reserved for a bus. */
export type PinUse =
  | { kind: "io"; name: string; role: IoRole | null; type: string }
  | { kind: "hdl"; name: string; dir: "in" | "out" | "inout" | "clock" }
  | { kind: "bus"; fn: string };

export type Filter = "all" | "digital" | "analog" | "pwm" | "serial" | "spi" | "i2c";

const FILTER_TEST: Record<Exclude<Filter, "all">, (f: string) => boolean> = {
  digital: (f) => f === "gpio",
  analog: (f) => f.startsWith("adc"),
  pwm: (f) => f.startsWith("pwm") || /^tim\d+\.ch/.test(f),
  serial: (f) => /^(uart|usart|lpuart|uarte|sercom)/.test(f),
  spi: (f) => f.startsWith("spi"),
  i2c: (f) => f.startsWith("i2c"),
};

export function matches(p: CfgPin, filter: Filter, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q && ![p.label, p.chipPin ?? "", ...(p.names ?? [])].some((s) => s.toLowerCase().includes(q))) return false;
  return filter === "all" || p.functions.some(FILTER_TEST[filter]);
}

export const ROLE_ICON: Record<RoleId, IconName> = {
  output: "arrow",
  input: "login",
  input_pullup: "login",
  analog: "sliders",
  pwm: "signal",
  bus: "link",
};

/** One letter drawn on the pin in the diagram, so the use is not shown by colour alone. */
export function letterOf(u: PinUse): string {
  if (u.kind === "bus") return "B";
  if (u.kind === "hdl") return u.dir === "in" ? "I" : u.dir === "clock" ? "C" : "O";
  return u.role === "analog" ? "A" : u.role === "pwm" ? "P" : u.role === "output" ? "O" : "I";
}

export function PinToolbar({
  pins,
  filter,
  onFilter,
  query,
  onQuery,
  onFind,
  used,
  conflicts,
}: {
  pins: CfgPin[];
  filter: Filter;
  onFilter: (f: Filter) => void;
  query: string;
  onQuery: (q: string) => void;
  /** Enter in the search field: select the first match. */
  onFind: () => void;
  used: number;
  conflicts: number;
}) {
  const t = useTranslations("ide.pins");
  // Only the kinds of pin this board has.
  const present = (Object.keys(FILTER_TEST) as Exclude<Filter, "all">[]).filter((f) => pins.some((p) => p.functions.some(FILTER_TEST[f])));
  return (
    <div className={styles.toolbar} role="toolbar" aria-label={t("toolbar")}>
      <TextField
        label={t("find")}
        className={styles.find}
        size="md"
        icon="search"
        placeholder={t("findPlaceholder")}
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onFind();
          }
        }}
      />
      <Segmented<Filter>
        label={t("show")}
        value={filter}
        onChange={onFilter}
        options={[{ value: "all", label: t("filter.all") }, ...present.map((f) => ({ value: f, label: t(`filter.${f}`) }))]}
      />
      <span className={styles.summary} role="status">
        <span>
          <Icon name="check" size={14} />
          {t("usedCount", { count: used })}
        </span>
        <span data-bad={conflicts > 0}>
          <Icon name={conflicts > 0 ? "warning" : "success"} size={14} />
          {t("conflictCount", { count: conflicts })}
        </span>
      </span>
    </div>
  );
}

const KIND_NOTE: Record<string, string> = { power: "power", gnd: "ground", nc: "nc", control: "control", analog_ref: "control" };

export function PinInspector({
  pin,
  use,
  takenNames,
  chip,
  fpga,
  file,
  details,
  partners,
  onApply,
  onReserve,
  onRemove,
}: {
  pin: CfgPin | null;
  use: PinUse | null;
  /** io names already used by other pins. */
  takenNames: string[];
  chip: string;
  fpga: boolean;
  file: string;
  details: boolean;
  /** Other pins in conflict with this one, with their use. */
  partners: string[];
  onApply: (role: IoRole, name: string) => void;
  onReserve: (fn: string) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("ide.pins");
  const roles = pin ? rolesFor(pin.functions) : [];
  const ioRoles = roles.filter((r): r is Role & { id: IoRole } => r.id !== "bus");
  const busRoles = roles.filter((r) => r.id === "bus");
  const current: RoleId | null = use?.kind === "io" ? use.role : use?.kind === "bus" ? "bus" : null;
  // The form starts from what the pin does now; the parent remounts the inspector (key)
  // when the pin or its use changes.
  const startRole: RoleId | undefined = current ?? ioRoles[0]?.id;
  const [choice, setChoice] = useState<{ role: RoleId; fn: string } | null>(() =>
    startRole ? { role: startRole, fn: use?.kind === "bus" ? use.fn : (roles.find((r) => r.id === startRole)?.fn ?? "") } : null,
  );
  const [name, setName] = useState(() =>
    use?.kind === "io" ? use.name : startRole && startRole !== "bus" ? suggestName(startRole, takenNames) : "",
  );

  if (!pin) {
    return (
      <div className={styles.empty}>
        <Icon name="pin" size={22} />
        <p>{t("hint")}</p>
      </div>
    );
  }

  const facts = [
    pin.aliasOf ? t("sameAs", { pin: pin.aliasOf }) : null,
    details && pin.chipPin ? `${t("chipPin")}: ${pin.chipPin}` : null,
    details ? (pin.names ?? []).filter((n) => n !== pin.label).join(", ") || null : null,
  ].filter(Boolean);
  const can = [...new Set(pin.functions.map((f) => functionKey(f)))].filter((k) => k !== "reserved" && k !== "other");
  const usable = ioRoles.length > 0 || busRoles.length > 0;
  const ioChoice = choice && choice.role !== "bus" ? (choice.role as IoRole) : null;
  const problem = ioChoice ? nameProblem(name, takenNames) : null;
  const line = ioChoice && pin.ioPin ? ioText(name || "…", ioType(ioChoice, chip), pin.ioPin) : null;
  const unchanged =
    (use?.kind === "io" && ioChoice === use.role && name === use.name) || (use?.kind === "bus" && choice?.role === "bus" && choice.fn === use.fn);

  return (
    <div className={styles.inspector}>
      <div className={styles.pinHead}>
        <span className={`mono ${styles.pinLabel}`}>{pin.label}</span>
        <span className={styles.pinState}>
          {use ? (
            <Badge tone={partners.length ? "error" : "accent"} icon={partners.length ? "warning" : "check"}>
              {use.kind === "bus" ? t("reserved") : t("inUse", { name: use.name })}
            </Badge>
          ) : (
            usable && <Badge>{t("free")}</Badge>
          )}
        </span>
      </div>
      {facts.length > 0 && <p className={styles.facts}>{facts.join(" · ")}</p>}
      {can.length > 0 && (
        <p className={styles.can}>
          {t("canDo")} {can.map((k) => t(`fn.${k}`)).join(", ")}
        </p>
      )}

      {partners.length > 0 && <Alert tone="error" title={t("conflictTitle")}>{t("conflictWith", { pins: partners.join(", ") })}</Alert>}

      {use?.kind === "hdl" && <Alert tone="info">{t("hdlUse", { name: use.name })}</Alert>}

      {!usable && !fpga && <p className={styles.note}>{t(`not.${KIND_NOTE[pin.kind ?? ""] ?? "other"}`)}</p>}

      {fpga && (
        <div className={styles.hdl}>
          <p className={styles.note}>{t("hdlHint")}</p>
          {pin.chipPin && <code className={styles.preview}>{`led: out bit @ pin(${pin.chipPin})`}</code>}
        </div>
      )}

      {!fpga && usable && (
        <>
          <fieldset className={styles.roles}>
            <legend>{t("useAs")}</legend>
            {ioRoles.map((r) => (
              <RoleCard
                key={r.id}
                group={`role-${pin.key}`}
                icon={ROLE_ICON[r.id]}
                title={t(`role.${r.id}.title`)}
                hint={t(`role.${r.id}.hint`)}
                checked={choice?.role === r.id}
                current={current === r.id}
                currentLabel={t("current")}
                onPick={() => {
                  setChoice({ role: r.id, fn: r.fn });
                  if (use?.kind !== "io") setName(suggestName(r.id, takenNames));
                }}
              />
            ))}
            {busRoles.length > 0 && (
              <div className={styles.busGroup}>
                <span className={styles.busTitle}>{t("busTitle")}</span>
                {busRoles.map((r) => (
                  <RoleCard
                    key={r.fn}
                    group={`role-${pin.key}`}
                    icon="link"
                    title={busLabel(t, r.fn)}
                    hint={details ? r.fn : t("busHint")}
                    checked={choice?.role === "bus" && choice.fn === r.fn}
                    current={use?.kind === "bus" && use.fn === r.fn}
                    currentLabel={t("current")}
                    compact
                    onPick={() => setChoice({ role: "bus", fn: r.fn })}
                  />
                ))}
              </div>
            )}
          </fieldset>

          {ioChoice && (
            <>
              <TextField
                label={t("name")}
                size="md"
                icon="code"
                className="mono"
                value={name}
                onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))}
                error={problem ? t(`nameProblem.${problem}`) : null}
                hint={t("nameHint")}
              />
              {line && (
                <div className={styles.previewBox}>
                  <span>{t("lineIn", { file })}</span>
                  <code className={styles.preview}>{line}</code>
                </div>
              )}
            </>
          )}

          <div className={styles.actions}>
            {ioChoice && (
              <Button variant="primary" icon={use?.kind === "io" ? "check" : "plus"} disabled={!!problem || !pin.ioPin || unchanged} onClick={() => onApply(ioChoice, name)}>
                {use?.kind === "io" ? t("update") : t("add")}
              </Button>
            )}
            {choice?.role === "bus" && (
              <Button variant="primary" icon="link" disabled={unchanged} onClick={() => onReserve(choice.fn)}>
                {t("reserve")}
              </Button>
            )}
            {use && use.kind !== "hdl" && (
              <Button variant="ghost" icon="close" onClick={onRemove}>
                {use.kind === "io" ? t("removeIo") : t("unreserve")}
              </Button>
            )}
          </div>
          {use?.kind === "io" && <p className={styles.note}>{t("removeNote", { file })}</p>}
        </>
      )}
    </div>
  );
}

/** Plain-language name of a bus function: "I²C data (SDA)", "Serial transmit (TX)"… */
function busLabel(t: (k: string) => string, fn: string): string {
  const bus = functionKey(fn);
  const sig = (fn.split(/[.:]/).at(-1) ?? fn).toLowerCase();
  const known = ["tx", "rx", "sck", "miso", "mosi", "ss", "sda", "scl"];
  return known.includes(sig) ? t(`bus.${sig}`) : `${t(`fn.${bus}`)} (${sig.toUpperCase()})`;
}

function RoleCard({
  group,
  icon,
  title,
  hint,
  checked,
  current,
  currentLabel,
  compact,
  onPick,
}: {
  group: string;
  icon: IconName;
  title: string;
  hint: string;
  checked: boolean;
  current: boolean;
  currentLabel: string;
  compact?: boolean;
  onPick: () => void;
}) {
  return (
    <label className={styles.role} data-checked={checked} data-compact={compact}>
      <input type="radio" name={group} className="sr-only" checked={checked} onChange={onPick} />
      <span className={styles.roleIcon}>
        <Icon name={icon} size={16} />
      </span>
      <span className={styles.roleText}>
        <strong>{title}</strong>
        {!compact && <span>{hint}</span>}
      </span>
      {current && <span className={styles.roleNow}>{currentLabel}</span>}
    </label>
  );
}

export function UsedPins({
  pins,
  usage,
  conflicts,
  selected,
  onSelect,
}: {
  pins: CfgPin[];
  usage: Record<string, PinUse>;
  conflicts: Set<string>;
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const t = useTranslations("ide.pins");
  const used = pins.filter((p) => usage[p.key]);
  return (
    <section className={styles.used} aria-label={t("usedTitle")}>
      <h3 className={styles.sectionTitle}>{t("usedTitle")}</h3>
      {used.length === 0 ? (
        <p className={styles.note}>{t("noneUsed")}</p>
      ) : (
        <ul>
          {used.map((p) => {
            const u = usage[p.key] as PinUse;
            return (
              <li key={p.key}>
                <button type="button" aria-pressed={p.key === selected} data-conflict={conflicts.has(p.key)} onClick={() => onSelect(p.key)}>
                  <span className={`mono ${styles.usedPin}`}>{p.label}</span>
                  <span className={`mono ${styles.usedName}`}>{u.kind === "bus" ? "—" : u.name}</span>
                  <span className={styles.usedRole}>
                    {conflicts.has(p.key) && <Icon name="warning" size={13} />}
                    <UseText use={u} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function UseText({ use }: { use: PinUse }): ReactNode {
  const t = useTranslations("ide.pins");
  if (use.kind === "bus") return busLabel(t, use.fn);
  if (use.kind === "hdl") return t(`hdlDir.${use.dir}`);
  return use.role ? t(`role.${use.role}.title`) : use.type;
}

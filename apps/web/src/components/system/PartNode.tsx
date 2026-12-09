"use client";

// A lab component on the system diagram: LED, push button, switch, potentiometer or
// buzzer. Components that drive a signal have an output on the right; components that
// are driven have an input on the left. During a simulation the controls are live.
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/Icon";
import { PART_PINS, POT_MAX, type Part } from "@/lib/parts";
import styles from "./system.module.css";

export interface PartData extends Record<string, unknown> {
  part: Part;
  /** Current value of the component's signal ("true", "false", a number) or null. */
  value: string | null;
  connected: boolean;
  /** Controls work only while a simulation is loaded. */
  live: boolean;
  onPress: (id: string) => void;
  onToggle: (id: string) => void;
  onPot: (id: string, value: number) => void;
}

const LED_COLOR: Record<string, string> = { red: "#e5484d", green: "#30a46c", yellow: "#f5d90a", blue: "#3e63dd" };
const ICON: Record<string, string> = {
  led: "◉",
  button: "⏺",
  switch: "⇆",
  pot: "⟳",
  buzzer: "♪",
  limit: "⊣",
  temp: "°",
  light: "☼",
  distance: "↔",
  relay: "⎍",
  motor: "⚙",
};

export function PartNode({ data, selected }: NodeProps<Node<PartData>>) {
  const t = useTranslations("system.parts");
  const { part, value, connected, live } = data;
  const pin = PART_PINS[part.kind];
  const on = value === "true" || (value !== null && value !== "false" && value !== "0" && !pin.analog);
  const state = value === null ? t("idle") : pin.analog ? value : on ? t("on") : t("off");

  return (
    <div className={`${styles.part} ${selected ? styles.nodeSelected : ""}`}>
      {pin.pin === "in" && (
        <Handle type="target" position={Position.Left} id="in" className={styles.handle} data-connected={connected}>
          {connected ? <Icon name="check" size={10} /> : null}
        </Handle>
      )}
      <div className={styles.partTitle}>
        <span aria-hidden="true">{ICON[part.kind]}</span>
        <strong>{part.id}</strong>
        <span className={styles.muted}>{t(`kind.${part.kind}`)}</span>
      </div>
      <div className={styles.partBody}>
        {part.kind === "led" && (
          <span
            className={styles.led}
            style={{ ["--led" as string]: LED_COLOR[part.color ?? "red"] }}
            data-on={on}
            role="img"
            aria-label={`${t("kind.led")} ${state}`}
          />
        )}
        {part.kind === "buzzer" && <span className={styles.muted}>{on ? `♪ ${t("beeping")}` : t("silent")}</span>}
        {part.kind === "limit" && (
          <button className="nodrag" disabled={!live} aria-pressed={on} onClick={() => data.onToggle(part.id)}>
            {on ? t("on") : t("off")}
          </button>
        )}
        {(part.kind === "temp" || part.kind === "light" || part.kind === "distance") && (
          <input
            className="nodrag"
            type="range"
            min={0}
            max={POT_MAX}
            disabled={!live}
            value={Number(value ?? 0)}
            aria-label={t(`kind.${part.kind}`)}
            onChange={(e) => data.onPot(part.id, Number(e.target.value))}
          />
        )}
        {part.kind === "button" && (
          <button className="nodrag" disabled={!live} onClick={() => data.onPress(part.id)}>
            {t("press")}
          </button>
        )}
        {part.kind === "switch" && (
          <button className="nodrag" disabled={!live} aria-pressed={on} onClick={() => data.onToggle(part.id)}>
            {on ? t("on") : t("off")}
          </button>
        )}
        {part.kind === "pot" && (
          <input
            className="nodrag"
            type="range"
            min={0}
            max={POT_MAX}
            disabled={!live}
            value={Number(value ?? 0)}
            aria-label={t("kind.pot")}
            onChange={(e) => data.onPot(part.id, Number(e.target.value))}
          />
        )}
        <span className={styles.value} data-on={on}>
          <Icon name={on ? "success" : "circle"} size={11} />
          {state}
        </span>
      </div>
      {pin.pin === "out" && (
        <Handle type="source" position={Position.Right} id="out" className={styles.handle} data-connected={connected}>
          {connected ? <Icon name="check" size={10} /> : null}
        </Handle>
      )}
    </div>
  );
}

// Product view on the landing page (design D-5): the editor, a signal trace and the
// status bar, drawn from the app's own tokens, so it follows the theme and shows no
// vendor screen. The program is the IDE's starting program, as the formatter prints it.
import type { ReactElement } from "react";
import { Icon } from "@/components/Icon";
import { LogoMark } from "@/components/ui";
import styles from "./home.module.css";

export const SAMPLE = `## Blink the on-board LED twice a second.
module blink for mcu on arduino_uno_r3
io led: gpio.output @ D13
task blink every 500 ms (prio 1):
  led.toggle()

safety:
  safe_state:
    led.write(false)`;

const KEYWORDS = /\b(module|for|mcu|on|io|task|every|ms|prio|safety|safe_state|false|true)\b/g;

/** Minimal highlighting for the static sample (comments, keywords, pins, numbers). */
function highlight(line: string, i: number) {
  if (line.startsWith("##")) {
    return (
      <span key={i} className={styles.tokComment}>
        {line}
      </span>
    );
  }
  const parts: (string | ReactElement)[] = [];
  let last = 0;
  const re = new RegExp(`${KEYWORDS.source}|(@ D\\d+)|(\\b\\d+\\b)`, "g");
  for (const m of line.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(line.slice(last, at));
    const cls = m[2] ? styles.tokPin : m[3] ? styles.tokNum : styles.tokKey;
    parts.push(
      <span key={at} className={cls}>
        {m[0]}
      </span>,
    );
    last = at + m[0].length;
  }
  parts.push(line.slice(last));
  return <span key={i}>{parts}</span>;
}

// LED toggles every 500 ms: high 0–0.5 s, low 0.5–1 s… over 3 s (200 px per second).
const WAVE = "M0 40 V8 H100 V40 H200 V8 H300 V40 H400 V8 H500 V40 H600";
const TICKS = [0, 100, 200, 300, 400, 500];

export function HeroVisual({
  labels,
}: {
  labels: Record<"label" | "project" | "board" | "simulated" | "run" | "pins" | "board3d" | "trace" | "problems" | "time", string>;
}) {
  return (
    <figure className={styles.visual} role="img" aria-label={labels.label}>
      <div className={styles.window} aria-hidden="true">
        <div className={styles.winBar}>
          <LogoMark size={16} />
          <span className={styles.winTitle}>
            {labels.project} <span>/ {labels.board}</span>
          </span>
          <span className={styles.winBadge}>
            <span className={styles.liveDot} />
            {labels.simulated}
          </span>
        </div>
        <div className={styles.winBody}>
          <div className={styles.winRail}>
            <Icon name="files" size={16} />
            <Icon name="mcu" size={16} />
            <Icon name="cube" size={16} />
          </div>
          <div className={styles.winMain}>
            <div className={styles.winTabs}>
              <span data-active="true">
                <Icon name="code" size={13} />
                main.neuron
              </span>
              <span>
                <Icon name="pin" size={13} />
                {labels.pins}
              </span>
              <span>
                <Icon name="cube" size={13} />
                {labels.board3d}
              </span>
              <span className={styles.winRun}>
                <Icon name="play" size={12} />
                {labels.run}
              </span>
            </div>
            <pre className={styles.code}>
              <code>
                {SAMPLE.split("\n").map((line, i) => (
                  <span key={i} className={styles.line}>
                    <span className={styles.ln}>{i + 1}</span>
                    {highlight(line, i)}
                    {"\n"}
                  </span>
                ))}
              </code>
            </pre>
            <div className={styles.trace}>
              <div className={styles.traceHead}>
                <span>{labels.trace}</span>
                <span className="mono">led · D13</span>
              </div>
              <svg viewBox="0 0 600 56" preserveAspectRatio="none" className={styles.traceSvg}>
                {TICKS.map((x) => (
                  <line key={x} x1={x} x2={x} y1={0} y2={48} className={styles.traceGrid} />
                ))}
                <path d={WAVE} className={styles.traceWave} vectorEffect="non-scaling-stroke" />
              </svg>
              <div className={styles.traceAxis}>
                <span>0 s</span>
                <span>1 s</span>
                <span>2 s</span>
                <span>3 s</span>
              </div>
            </div>
          </div>
        </div>
        <div className={styles.winStatus}>
          <span>
            <Icon name="success" size={12} />
            {labels.problems}
          </span>
          <span>{labels.board}</span>
          <span className={styles.grow} />
          <span className="mono">{labels.time}</span>
        </div>
      </div>
    </figure>
  );
}

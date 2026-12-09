"use client";

// PLC workbench, I/O monitor: the I/O table with live states, inputs the user switches or
// forces while the program runs, and the rungs with their energised outputs. The program
// runs in the interpreter; every change of an input re-runs it from the start with all
// changes so far, so the result is deterministic.
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { runFiles, type TraceEvent } from "@/compiler/client";
import { parsePlc } from "@/lib/plc";
import { valueAt } from "@/lib/systemSim";
import { Icon } from "@/components/Icon";
import styles from "./ide.module.css";

const RUN_NS = 60_000_000_000; // one minute of PLC time

interface Change {
  t_ns: number;
  name: string;
  value: boolean;
}

export function PlcMonitor({
  file,
  code,
  context,
  onOutput,
}: {
  file: string;
  code: string;
  context?: Record<string, string>;
  onOutput: (text: string) => void;
}) {
  const t = useTranslations("plc");
  const program = useMemo(() => parsePlc(code), [code]);
  const [changes, setChanges] = useState<Change[]>([]);
  const [forced, setForced] = useState<Set<string>>(new Set());
  const [events, setEvents] = useState<TraceEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [running, setRunning] = useState(false);
  const started = useRef(0);

  const runWith = async (list: Change[]) => {
    const scenario = list.map((c) => `at ${c.t_ns} ns: ${c.name} = ${c.value}`).join("\n");
    const r = await runFiles({ ...(context ?? {}), [file]: code }, RUN_NS, scenario);
    if (!r.ok) {
      setError(r.error.message);
      setEvents(null);
      setRunning(false);
      return;
    }
    setError(null);
    setEvents(r.events);
  };

  const start = async () => {
    setChanges([]);
    setForced(new Set());
    setNow(0);
    started.current = performance.now();
    await runWith([]);
    setRunning(true);
    onOutput(t("started"));
  };

  const stop = () => {
    setRunning(false);
    onOutput(t("stopped"));
  };

  // PLC time follows the wall clock while running.
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const ns = Math.min((performance.now() - started.current) * 1e6, RUN_NS);
      setNow(ns);
      if (ns >= RUN_NS) setRunning(false);
    }, 50);
    return () => clearInterval(id);
  }, [running]);

  const inputValue = (name: string) => {
    let v = false;
    for (const c of changes) if (c.name === name && c.t_ns <= now) v = c.value;
    return v;
  };

  const setInput = (name: string, value: boolean) => {
    const list = [...changes, { t_ns: Math.round(now), name, value }];
    setChanges(list);
    void runWith(list);
  };

  const toggleForce = (name: string) => {
    const next = new Set(forced);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setForced(next);
  };

  const outputValue = (name: string) => valueAt(events ?? [], name, now);

  return (
    <div style={{ padding: 12 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
        {running ? (
          <button onClick={stop}><Icon name="stop" size={12} /> {t("stop")}</button>
        ) : (
          <button className="btn-primary" onClick={() => void start()}>
            <Icon name="play" size={12} /> {t("run")}
          </button>
        )}
        <span className={styles.muted}>
          {running ? t("runningAt", { seconds: (now / 1e9).toFixed(1) }) : t("idle")}
          {program.scan && ` · ${t("scan", { scan: program.scan })}`}
        </span>
      </div>
      {error && <p role="alert"><Icon name="warning" size={14} /> {t("failed", { message: error })}</p>}
      {program.io.length === 0 && <p className={styles.muted}>{t("noIo")}</p>}
      <table className={styles.table}>
        <thead>
          <tr>
            <th>{t("name")}</th>
            <th>{t("address")}</th>
            <th>{t("direction")}</th>
            <th>{t("state")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {program.io.map((io) => {
            const isIn = io.direction === "in";
            const v = isIn ? inputValue(io.name) : outputValue(io.name) === "true";
            const isForced = forced.has(io.name);
            const word = !running && !isIn ? t("unknown") : v ? t("on") : t("off");
            return (
              <tr key={io.name}>
                <td>
                  <strong>{io.name}</strong>
                </td>
                <td className="mono">{io.address}</td>
                <td>{isIn ? t("input") : t("output")}</td>
                <td>
                  <span className={styles.signal} data-state={!running && !isIn ? "unknown" : isForced ? "forced" : v ? "on" : "off"}>
                    <Icon name={isForced ? "lock" : v ? "check" : "circle"} size={12} /> {isForced ? `${t("forced")} · ${word}` : word}
                  </span>
                </td>
                <td>
                  {isIn && (
                    <span style={{ display: "inline-flex", gap: 4 }}>
                      <button disabled={!running || isForced} onClick={() => setInput(io.name, !v)} aria-pressed={v}>
                        {v ? t("switchOff") : t("switchOn")}
                      </button>
                      <button disabled={!running} onClick={() => toggleForce(io.name)} aria-pressed={isForced}>
                        {isForced ? t("release") : t("force")}
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {program.rungs.length > 0 && (
        <>
          <h3 className={styles.heading} style={{ marginTop: 16 }}>
            {t("rungs")}
          </h3>
          {program.rungs.map((r) => {
            const target = /^(\w+)\s*=/.exec(r.lines[0] ?? "")?.[1];
            const energised = running && target ? outputValue(target) === "true" : false;
            return (
              <div key={r.name} className={styles.rung} data-on={energised}>
                <span className={styles.muted}>{r.name}</span>
                <code>{r.lines.join(" ")}</code>
                <span className={styles.signal} data-state={energised ? "on" : "off"}>
                  <Icon name={energised ? "check" : "circle"} size={12} /> {energised ? t("on") : t("off")}
                </span>
              </div>
            );
          })}
        </>
      )}
      <p className={styles.muted}>{t("forceNote")}</p>
    </div>
  );
}

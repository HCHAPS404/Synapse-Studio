"use client";

// IDE shell (W-R1) with the microcontroller workbench: board picker (W-R2), pin
// configurator (W-R3), interactive 3D board (W-R4), properties, bottom panel and status
// bar. Temporary layout; the final design comes from Figma.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  boardPins,
  conflicts as findConflicts,
  loadTargets,
  simLevel,
  friendlyName,
  functionKey,
  type Board,
  type BoardPin,
  type Chip,
  type TargetIndex,
} from "@/lib/targets";
import dynamic from "next/dynamic";
import { run as runProgram, type Diagnostic } from "@/compiler/client";
import { blinkTemplate, fpgaTemplate, ledIo, outputPins, retarget, type Playback } from "@/lib/program";
import { getProject, saveProject, writeFile, type Project } from "@/lib/projects";
import { Board3D } from "./Board3D";
import { Explorer } from "./Explorer";
import { Splitter } from "./Splitter";
import {
  EMPTY_PINS,
  parsePinChoices,
  pinChoicesText,
  readScratchPins,
  writeScratchPins,
  type PinChoices,
} from "@/lib/pinChoices";
import { diagramPins, loadBoardModel, type DiagramPin } from "@/lib/models";
import { PinDiagram } from "./PinDiagram";
import { Icon } from "@/components/Icon";
import { PlcMonitor } from "./PlcMonitor";
import { isPlc } from "@/lib/plc";
import { DetailsToggle } from "@/components/DetailsToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { useDetails } from "@/lib/details";
import { PinView } from "./PinView";
import styles from "./ide.module.css";

// Monaco only runs in the browser.
const CodeEditor = dynamic(() => import("./CodeEditor").then((m) => m.CodeEditor), { ssr: false });

const FILE = "main.neuron";
const RUN_NS = 10_000_000_000; // each Run simulates 10 s
const RAIL = 60; // activity rail width (icon + label)
/** Compiler notes shown only with technical details on (NL0402: no timing model for WCET). */
const EXPERT_NOTES = new Set(["NL0402"]);

type Tab = "code" | "pins" | "board3d" | "io";
type BottomTab = "output" | "problems" | "serial";

function fmtBytes(n: number | null): string {
  if (n === null) return "—";
  return n >= 1024 * 1024 ? `${n / (1024 * 1024)} MiB` : `${n / 1024} KiB`;
}

function fmtHz(n: number | null): string {
  if (n === null) return "—";
  return n >= 1e6 ? `${n / 1e6} MHz` : `${n / 1e3} kHz`;
}

export function Workbench({ projectId = null }: { projectId?: string | null }) {
  const t = useTranslations("ide");
  const tx = useTranslations("explorer");
  const details = useDetails();
  const [targets, setTargets] = useState<TargetIndex | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [boardName, setBoardName] = useState("arduino_uno_r3");
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("code");
  const [bottom, setBottom] = useState<BottomTab>("output");
  const [selected, setSelected] = useState<string | null>(null);
  // Scratch mode keeps pin choices in this browser, per board; projects keep them in
  // src/<device>.pins.json next to the device code (W11).
  const [scratchPins, setScratchPins] = useState<PinChoices>(EMPTY_PINS);
  const [simNs, setSimNs] = useState(0);
  // Rail (Files / Devices) and panel sizes, as in the Figma IDE workspace (3C).
  const [rail, setRail] = useState<"files" | "devices">("files");
  const [sideW, setSideW] = useState(260);
  const [propsW, setPropsW] = useState(280);
  const [bottomH, setBottomH] = useState(200);
  const [source, setSource] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [reveal, setReveal] = useState<{ line: number; col: number; n: number } | null>(null);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [output, setOutput] = useState("");
  const [serial, setSerial] = useState<string[]>([]);
  // Project mode (P-R3): the project, the open file and the autosave state.
  const [project, setProject] = useState<Project | null>(null);
  const [missing, setMissing] = useState(false);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadTargets()
      .then(setTargets)
      .catch((e: unknown) => setError(String(e)));
  }, []);

  useEffect(() => {
    if (!projectId) return;
    void getProject(projectId).then((p) => {
      if (!p) return setMissing(true);
      setProject(p);
      const first = p.devices[0] ? `src/${p.devices[0].id}.neuron` : null;
      setActiveFile(first && p.files[first] !== undefined ? first : (Object.keys(p.files).find((f) => f.endsWith(".neuron")) ?? null));
    });
  }, [projectId]);

  // Every change is saved 500 ms after the last edit.
  const updateProject = (next: Project) => {
    setProject(next);
    setSaving(true);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void saveProject(next).then(() => setSaving(false));
    }, 500);
  };

  // In a project the board is the one of the device whose file is open.
  const activeDevice = project?.devices.find((d) => activeFile === `src/${d.id}.neuron`) ?? null;
  const projectBoard = activeDevice?.kind === "mcu" ? activeDevice.type : null;
  const effectiveBoard = project ? (projectBoard ?? boardName) : boardName;
  const file = project ? (activeFile ?? FILE) : FILE;
  const context = useMemo(() => {
    if (!project) return undefined;
    const others = { ...project.files };
    delete others[file];
    return others;
  }, [project, file]);

  const board: Board | undefined = targets?.boards.find((b) => b.name === effectiveBoard) ?? targets?.boards[0];
  const chip: Chip | undefined = targets?.chips.find((c) => c.name === board?.chip);
  // FPGA boards: the pin labels of the board model (LD0, SW0, BTNC…), when there is one.
  // Boards with a model also have Martin's pinout diagram, used as the pin configurator.
  const [modelPins, setModelPins] = useState<{
    board: string;
    pins: BoardPin[];
    diagram: DiagramPin[];
    svg?: string;
    title: string;
  } | null>(null);
  useEffect(() => {
    if (!board) return;
    let alive = true;
    void loadBoardModel(board.name).then((m) => {
      if (!alive || !m) return;
      setModelPins({
        board: board.name,
        pins: m.pinout.pins
          .filter((p) => p.chipPin)
          .map((p) => ({ label: p.label, chipPin: p.chipPin as string, functions: p.functions })),
        diagram: diagramPins(m.pinout),
        svg: m.svg,
        title: m.pinout.title,
      });
    });
    return () => {
      alive = false;
    };
  }, [board]);
  const model = modelPins?.board === board?.name ? modelPins : null;
  const pins = useMemo(() => {
    if (board?.kind === "fpga" && model) return model.pins;
    return board && chip ? boardPins(board, chip) : [];
  }, [board, chip, model]);
  const pinFile = project && activeDevice && (activeDevice.kind === "mcu" || activeDevice.kind === "fpga") ? `src/${activeDevice.id}.pins.json` : null;
  const pinChoices = pinFile && project ? parsePinChoices(project.files[pinFile]) : scratchPins.board === effectiveBoard ? scratchPins : readScratchPins(effectiveBoard);
  const assigned = pinChoices.assigned;
  const names = pinChoices.names;
  const savePins = (next: PinChoices) => {
    if (pinFile && project) {
      updateProject(writeFile(project, pinFile, pinChoicesText(next)));
    } else {
      const withBoard = { ...next, board: effectiveBoard };
      setScratchPins(withBoard);
      writeScratchPins(withBoard);
    }
  };
  const diagram = model?.svg ? model : null;
  const conflicts = useMemo(() => {
    const chipOf = new Map<string, string | null>(
      diagram ? diagram.diagram.map((p) => [p.key, p.chipPin]) : pins.map((p) => [p.label, p.chipPin]),
    );
    return findConflicts(assigned, (k) => chipOf.get(k));
  }, [assigned, diagram, pins]);
  const selectedPin = pins.find((p) => p.label === selected) ?? null;
  // The starting program follows the board until the user edits it.
  const template = board && chip ? (board.kind === "fpga" ? fpgaTemplate(board) : blinkTemplate(board, pins)) : "";
  const code = project ? (activeFile ? (project.files[activeFile] ?? "") : "") : (source ?? template);
  const isMcuFile = !project || activeDevice?.kind === "mcu" || activeDevice?.kind === "fpga";
  const isPlcFile = isPlc(code);
  const hasErrors = diagnostics.some((d) => d.severity === "error");

  const chooseBoard = (name: string) => {
    setBoardName(name);
    setSelected(null);
    setPlayback(null);
    setSource((s) => (s === null || s === template ? null : retarget(s, name)));
  };

  const run = async () => {
    if (!board) return;
    if (hasErrors) {
      setOutput(t("run.checkFirst"));
      setBottom("problems");
      return;
    }
    setOutput(t("run.running"));
    setBottom("output");
    const r = await runProgram(file, code, RUN_NS);
    if (!r.ok) {
      setOutput(t("run.failed", { message: r.error.message }));
      if (r.diagnostics?.length) setDiagnostics(r.diagnostics);
      return;
    }
    setOutput(details ? r.trace : summary(r.events));
    setSerial(r.events.filter((e) => e.kind === "LOG").map((e) => `${(e.t_ns / 1e6).toFixed(3)} ms  ${e.value || e.name}`));
    setPlayback({
      events: r.events,
      ledIo: isMcuFile ? ledIo(code, board, pins) : null,
      pinOf: isMcuFile ? outputPins(code, pins) : {},
      endNs: r.end_ns,
    });
    if (isMcuFile) setTab("board3d");
  };

  const stop = () => setPlayback(null);

  // A problem row opens its file at the line (S7).
  const openProblem = (path: string, line: number, col: number) => {
    if (project && path !== activeFile && project.files[path] !== undefined) setActiveFile(path);
    setTab("code");
    setReveal((r) => ({ line, col, n: (r?.n ?? 0) + 1 }));
  };

  // Plain summary of a run: how often each output changed.
  const summary = (events: { kind: string; name: string }[]) => {
    const counts = new Map<string, number>();
    for (const e of events) if (e.kind === "OUT") counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
    const lines = [...counts].map(([name, n]) => t("run.changed", { name, count: n }));
    return [t("run.ranFor", { seconds: RUN_NS / 1e9 }), ...lines].join("\n");
  };

  const assign = (label: string, fn: string | null) => {
    const next = { ...assigned };
    if (fn) next[label] = fn;
    else delete next[label];
    savePins({ ...pinChoices, assigned: next });
  };

  const visibleBoards = (targets?.boards ?? []).filter(
    (b) => b.name.includes(query.toLowerCase()) || b.chip.includes(query.toLowerCase()),
  );

  // Simple mode hides notes that only matter with a timing model or other expert setup.
  const shownDiagnostics = details ? diagnostics : diagnostics.filter((d) => !EXPERT_NOTES.has(d.code));
  const problems = [
    ...shownDiagnostics.map((d) => d.rendered || `${d.code} ${d.file || file}:${d.start.line}:${d.start.col} ${d.message}`),
    ...[...conflicts].map((label) => `${label}: ${t("pins.conflict")} (${assigned[label]})`),
  ];

  return (
    <div
      className={styles.shell}
      style={{ gridTemplateColumns: `${RAIL}px ${sideW}px 1fr ${propsW}px`, gridTemplateRows: `1fr ${bottomH}px 28px` }}
    >
      <nav className={styles.activity} aria-label={t("activity.label")}>
        <button className={styles.activityButton} aria-pressed={rail === "files"} onClick={() => setRail("files")}>
          <Icon name="files" size={20} />
          <span>{t("activity.files")}</span>
        </button>
        <button className={styles.activityButton} aria-pressed={rail === "devices"} onClick={() => setRail("devices")}>
          <Icon name="devices" size={20} />
          <span>{t("activity.devices")}</span>
        </button>
        <Link className={styles.activityButton} href={project ? `/lab?project=${encodeURIComponent(project.id)}` : "/lab"}>
          <Icon name="lab" size={20} />
          <span>{t("activity.lab")}</span>
        </Link>
      </nav>
      <Splitter axis="x" value={sideW} min={180} max={520} onChange={setSideW} label={t("splitter.side")} style={{ left: RAIL + sideW - 3 }} />
      <Splitter axis="x" value={propsW} min={200} max={480} invert onChange={setPropsW} label={t("splitter.props")} style={{ right: propsW - 3 }} />
      <Splitter axis="y" value={bottomH} min={80} max={520} invert onChange={setBottomH} label={t("splitter.bottom")} style={{ bottom: 28 + bottomH - 3, left: RAIL }} />

      <aside className={styles.side} aria-label={project ? tx("title") : t("side.boards")}>
        {projectId && (
          <p style={{ margin: "0 0 8px" }}>
            <Link href="/projects" className={styles.muted}>
              ← {tx("projects")}
            </Link>
          </p>
        )}
        {missing && (
          <div>
            <p role="alert">△ {tx("noProject")}</p>
            <Link href="/projects" className="btn-primary" style={{ display: "inline-block", padding: "6px 12px", borderRadius: 8, textDecoration: "none" }}>
              ← {tx("projects")}
            </Link>
          </div>
        )}
        {project && targets && (
          <>
            <h2 style={{ fontSize: 15, margin: "0 0 8px" }}>{project.name}</h2>
            <Explorer
              show={rail}
              project={project}
              targets={targets}
              active={activeFile}
              onOpen={(path) => {
                setActiveFile(path);
                setPlayback(null);
                setTab("code");
              }}
              onChange={updateProject}
            />
          </>
        )}
        {!projectId && (
          <>        <h2 className={styles.heading}>{t("side.boards")}</h2>
        <input
          className={styles.search}
          placeholder={t("side.search")}
          aria-label={t("side.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {!targets && !error && <p className={styles.muted}>{t("loading")}</p>}
        {error && <p role="alert">{t("error", { message: error })}</p>}
        {(["mcu", "fpga"] as const).map((kind) => (
          <div key={kind}>
            <h3 className={styles.heading}>{t(`side.group.${kind}`)}</h3>
        {visibleBoards.filter((b) => b.kind === kind).map((b) => {
          const level = simLevel(b.chip);
          return (
            <button
              key={b.name}
              className={styles.boardItem}
              aria-pressed={b.name === board?.name}
              onClick={() => chooseBoard(b.name)}
            >
              <div>{friendlyName(b.name)}</div>
              {details && (
                <>
                  <div className={styles.muted}>
                    {b.name} · {t("side.chip")}: {b.chip}
                  </div>
                  <span className={level === "cycle" ? styles.badgeCycle : styles.badgeProgram}>
                    {t(`side.sim.${level}`)}
                  </span>
                </>
              )}
            </button>
          );
        })}
          </div>
        ))}
          </>
        )}
      </aside>

      <section className={styles.main} aria-label={t("tabs.label")}>
        <div className={styles.tabs} role="tablist">
          {(["code", "pins", "board3d", "io"] as const)
            .filter((id) => id === "code" || (id === "io" ? isPlcFile : isMcuFile && !isPlcFile))
            .map((id) => (
            <button key={id} className={styles.tab} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              {t(`tabs.${id}`)}
            </button>
          ))}
          <span style={{ flex: 1 }} />
          {playback ? (
            <button className={styles.tab} onClick={stop}>
              ■ {t("run.stop")}
            </button>
          ) : (
            <button className={styles.tab} onClick={() => void run()} disabled={!board}>
              ▶ {t("run.run")}
            </button>
          )}
        </div>
        <div className={styles.panel} role="tabpanel">
          {isPlcFile && tab === "io" && (
            <PlcMonitor file={file} code={code} context={context} onOutput={(text) => setOutput(text)} />
          )}
          {board && chip && (tab === "code" || (!isMcuFile && !(isPlcFile && tab === "io"))) && (!project || activeFile) && (
            <CodeEditor
              file={file}
              value={code}
              context={context}
              onChange={(text) => {
                if (project) {
                  if (activeFile && project.files[activeFile] !== text) updateProject(writeFile(project, activeFile, text));
                } else {
                  setSource(text === template ? null : text);
                }
              }}
              onDiagnostics={setDiagnostics}
              hide={details ? undefined : EXPERT_NOTES}
              reveal={reveal}
              ariaLabel={t("run.editor", { file })}
            />
          )}
          {board && chip && tab === "pins" && diagram?.svg && (
            <PinDiagram
              svgUrl={diagram.svg}
              title={diagram.title}
              pins={diagram.diagram}
              selected={selected}
              onSelect={setSelected}
              assigned={assigned}
              onAssign={assign}
              names={names}
              onName={(key, name) => savePins({ ...pinChoices, names: { ...names, [key]: name } })}
              conflicts={conflicts}
              details={details}
            />
          )}
          {board && chip && tab === "pins" && !diagram && (
            <PinView
              pins={pins}
              selected={selected}
              onSelect={setSelected}
              assigned={assigned}
              onAssign={assign}
              names={names}
              onName={(label, name) => savePins({ ...pinChoices, names: { ...names, [label]: name } })}
              conflicts={conflicts}
              details={details}
            />
          )}
          {board && chip && tab === "board3d" && (
            <Board3D
              key={board.name}
              board={board}
              pins={pins}
              selected={selected}
              onSelect={setSelected}
              playback={playback}
              onTime={setSimNs}
              onDone={() => setOutput((o) => `${o}\n${t("run.finished", { seconds: RUN_NS / 1e9 })}`)}
            />
          )}
        </div>
      </section>
      <aside className={styles.props} aria-label={t("props.title")}>
        <h2 className={styles.heading}>{t("props.title")}</h2>
        {selectedPin && (
          <>
            <h3 className={styles.heading}>{t("props.pin")}</h3>
            <p>
              <strong>{selectedPin.label}</strong>
              {details && ` · ${selectedPin.chipPin}`}
            </p>
            <p>
              {[...new Set(selectedPin.functions.map((f) => (details ? f : t(`pins.fn.${functionKey(f)}`))))].map((f) => (
                <span key={f} className={styles.fn}>
                  {f}
                </span>
              ))}
            </p>
          </>
        )}
        {board && chip ? (
          <>
            <h3 className={styles.heading}>{t("props.board")}</h3>
            <p style={{ margin: "0 0 6px" }}>
              <strong>{friendlyName(board.name)}</strong>
            </p>
            <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 8px", margin: 0 }}>
              <dt>{t("props.voltage")}</dt>
              <dd style={{ margin: 0 }}>{board.voltageMv ? `${board.voltageMv / 1000} V` : "—"}</dd>
            </dl>
            {details && (
              <>
            <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 8px", margin: "4px 0 0" }}>
              <dt>{t("side.chip")}</dt>
              <dd style={{ margin: 0 }}>{chip.name} ({chip.arch})</dd>
              <dt>{t("props.clock")}</dt>
              <dd style={{ margin: 0 }}>{fmtHz(board.sysclkHz ?? board.crystalHz)}</dd>
              <dt>{t("props.flash")}</dt>
              <dd style={{ margin: 0 }}>{fmtBytes(chip.flashBytes)}</dd>
              <dt>{t("props.ram")}</dt>
              <dd style={{ margin: 0 }}>{fmtBytes(chip.ramBytes)}</dd>
              <dt>{t("props.runtime")}</dt>
              <dd style={{ margin: 0 }}>{board.runtime ?? "—"}</dd>
              <dt>{t("props.programmer")}</dt>
              <dd style={{ margin: 0 }}>{board.programmer ?? "—"}</dd>
              <dt>{t("props.trust")}</dt>
              <dd style={{ margin: 0 }}>{board.trust ?? "—"}</dd>
            </dl>
            <h3 className={styles.heading}>{t("props.peripherals")}</h3>
            <p>
              {chip.peripherals.map((p) => (
                <span key={p.name} className={styles.fn}>
                  {p.name}
                </span>
              ))}
            </p>
            {board.note && <p className={styles.muted}>{board.note}</p>}
              </>
            )}
          </>
        ) : (
          <p className={styles.muted}>{t("props.none")}</p>
        )}
      </aside>

      <section className={styles.bottom} aria-label={t("bottom.label")}>
        <div className={styles.tabs} role="tablist">
          {(["output", "problems", "serial"] as const).map((b) => (
            <button key={b} className={styles.tab} role="tab" aria-selected={bottom === b} onClick={() => setBottom(b)}>
              {t(`bottom.${b}`)}
              {b === "problems" && problems.length > 0 ? ` (${problems.length})` : ""}
            </button>
          ))}
        </div>
        <div className={styles.panel} role="tabpanel">
          {bottom === "output" && (
            <pre className={styles.console}>
              {output ||
                (board
                  ? details
                    ? `${board.name} · ${chip?.name ?? ""} · ${pins.length} pins`
                    : t("bottom.ready", { board: friendlyName(board.name), pins: pins.length })
                  : "")}
            </pre>
          )}
          {bottom === "problems" &&
            (problems.length === 0 ? (
              <pre className={styles.console}>{t("bottom.noProblems")}</pre>
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{t("bottom.file")}</th>
                    <th>{t("bottom.line")}</th>
                    <th>{t("bottom.message")}</th>
                  </tr>
                </thead>
                <tbody>
                  {shownDiagnostics.map((d, i) => {
                    const path = d.file || file;
                    const isError = d.severity === "error";
                    return (
                      <tr
                        key={`d${i}`}
                        className={styles.problemRow}
                        tabIndex={0}
                        onClick={() => openProblem(path, d.start.line, d.start.col)}
                        onKeyDown={(e) => e.key === "Enter" && openProblem(path, d.start.line, d.start.col)}
                      >
                        <td className="mono">
                          <span className={styles.problemFile}>
                            <Icon name={isError ? "error" : "warning"} size={14} data-severity={d.severity} />
                            {path}
                          </span>
                        </td>
                        <td className="mono">{d.start.line}</td>
                        <td className="mono" data-severity={d.severity}>
                          <span className={styles.sr}>{isError ? t("bottom.error") : t("bottom.warning")}: </span>
                          {d.code} {d.message}
                          {details && d.help && <span className={styles.muted}> · {d.help}</span>}
                        </td>
                      </tr>
                    );
                  })}
                  {[...conflicts].map((label) => (
                    <tr
                      key={`c${label}`}
                      className={styles.problemRow}
                      tabIndex={0}
                      onClick={() => { setTab("pins"); setSelected(label); }}
                      onKeyDown={(e) => { if (e.key === "Enter") { setTab("pins"); setSelected(label); } }}
                    >
                      <td className="mono">
                        <span className={styles.problemFile}>
                          <Icon name="error" size={14} data-severity="error" />
                          {t("tabs.pins")}
                        </span>
                      </td>
                      <td className="mono">{label}</td>
                      <td data-severity="error">{t("pins.conflict")} ({assigned[label]})</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          {bottom === "serial" && (
            <pre className={styles.console}>{serial.length ? serial.join("\n") : t("bottom.serialHint")}</pre>
          )}
        </div>
      </section>

      <footer className={styles.status}>
        <span>
          {t("status.board")}: {board ? friendlyName(board.name) : "—"}
        </span>
        <span>{t("status.simulated")}</span>
        <span style={{ flex: 1 }} />
        <AccountMenu />
        <ThemeToggle />
        <DetailsToggle />
        {project && <span>{saving ? tx("saving") : tx("saved")}</span>}
        {project && activeFile && <span>{activeFile}</span>}
        <span>
          {t("status.time")}: {(simNs / 1e9).toFixed(2)} s
        </span>
      </footer>
    </div>
  );
}

"use client";

// IDE shell (W-R1) with the microcontroller workbench: board picker (W-R2), code and pin
// configurator (W-R3), properties, bottom panel and status bar. 3D models live in the
// lab bench, not here (W-R4 v2).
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
import { blinkTemplate, fpgaTemplate, retarget } from "@/lib/program";
import { deviceFile, deviceOfFile, devicePins } from "@/lib/layout";
import { getProject, saveProject, writeFile, type Project } from "@/lib/projects";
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
import { PinConfigurator } from "./PinConfigurator";
import type { CfgPin, PinUse } from "./PinParts";
import { ioType, parseHdlPins, parseIo, removeIo, rolesFor, setIo, type IoRole } from "@/lib/pinRoles";
import { Icon } from "@/components/Icon";
import { PlcMonitor } from "./PlcMonitor";
import { isPlc } from "@/lib/plc";
import { AppHeader } from "@/components/shell/AppHeader";
import { Badge, Button, PanelHeader } from "@/components/ui";
import { useCommands, type Command } from "@/lib/commands";
import { useDetails } from "@/lib/details";
import styles from "./ide.module.css";

// Monaco only runs in the browser.
const CodeEditor = dynamic(() => import("./CodeEditor").then((m) => m.CodeEditor), { ssr: false });

const FILE = "main.neuron";
const RUN_NS = 10_000_000_000; // each Run simulates 10 s
const RAIL = 56; // activity rail width (icon + label)
const STATUS = 24; // status bar height (--layout-status)
/** Compiler notes shown only with technical details on (NL0402: no timing model for WCET). */
const EXPERT_NOTES = new Set(["NL0402"]);

type Tab = "code" | "pins" | "io";
const TAB_ICON = { code: "code", pins: "pin", io: "signal" } as const;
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
  // <device>/<device>.pins.json next to the device code (W11).
  const [scratchPins, setScratchPins] = useState<PinChoices>(EMPTY_PINS);
  const [simNs, setSimNs] = useState(0);
  // Rail (Files / Devices) and panel sizes, as in the Figma IDE workspace (3C).
  const [rail, setRail] = useState<"files" | "devices">(projectId ? "files" : "devices");
  const [sideW, setSideW] = useState(260);
  const [propsW, setPropsW] = useState(280);
  const [bottomH, setBottomH] = useState(200);
  const [source, setSource] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [reveal, setReveal] = useState<{ line: number; col: number; n: number } | null>(null);
  // The current run, played on the status bar clock until Stop (W-R6 v2).
  const [playback, setPlayback] = useState<{ endNs: number } | null>(null);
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
      const first = p.devices[0] ? deviceFile(p.devices[0].id) : null;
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

  // In a project the board is the one of the device whose file is open: an MCU or FPGA
  // board itself, or the board a device manifest names (generic_artix7_board ->
  // artix7_35t_board). Other files (PLC, robot, system) have no board.
  const activeDevice = deviceOfFile(project?.devices ?? [], activeFile);
  const projectBoard =
    activeDevice && (activeDevice.kind === "mcu" || activeDevice.kind === "fpga")
      ? (targets?.devices.find((d) => d.name === activeDevice.type)?.target ?? activeDevice.type)
      : null;
  const effectiveBoard = project ? projectBoard : boardName;
  const file = project ? (activeFile ?? FILE) : FILE;
  const context = useMemo(() => {
    if (!project) return undefined;
    const others = { ...project.files };
    delete others[file];
    return others;
  }, [project, file]);

  // Never another board as a stand-in: a device without a known board shows none.
  const board: Board | undefined = effectiveBoard ? targets?.boards.find((b) => b.name === effectiveBoard) : undefined;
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
      if (!alive) return;
      if (!m) {
        setModelPins(null);
        return;
      }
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
  const pinFile = project && activeDevice && (activeDevice.kind === "mcu" || activeDevice.kind === "fpga") ? devicePins(activeDevice.id) : null;
  const pinChoices =
    pinFile && project
      ? parsePinChoices(project.files[pinFile])
      : !effectiveBoard
        ? EMPTY_PINS
        : scratchPins.board === effectiveBoard
          ? scratchPins
          : readScratchPins(effectiveBoard);
  const diagram = model?.svg ? model : null;
  // The starting program follows the board until the user edits it.
  const template = board && chip ? (board.kind === "fpga" ? fpgaTemplate(board) : blinkTemplate(board, pins)) : "";
  const code = project ? (activeFile ? (project.files[activeFile] ?? "") : "") : (source ?? template);

  // Pin configurator (W-R3 v2). The program's `io` lines (or HDL `@ pin(...)` ports) are
  // the uses of digital, analog and PWM pins; bus pins are reserved in the pins file.
  const isFpga = board?.kind === "fpga";
  const cfgPins = useMemo<CfgPin[]>(() => {
    const labels = new Set(pins.map((p) => p.label));
    if (diagram) {
      return diagram.diagram.map((p) => ({
        key: p.key,
        id: p.id,
        label: p.label,
        ioPin: labels.has(p.label) ? p.label : p.aliasOf && labels.has(p.aliasOf) ? p.aliasOf : null,
        chipPin: p.chipPin,
        functions: p.functions,
        kind: p.kind,
        aliasOf: p.aliasOf,
        names: p.names,
      }));
    }
    return pins.map((p) => ({ key: p.label, id: p.label, label: p.label, ioPin: p.label, chipPin: p.chipPin, functions: p.functions }));
  }, [diagram, pins]);
  const ios = useMemo(() => parseIo(code), [code]);
  const usage = useMemo(() => {
    const out: Record<string, PinUse> = {};
    if (isFpga) {
      for (const port of parseHdlPins(code)) {
        const p = cfgPins.find((q) => q.chipPin === port.pin || q.label === port.pin);
        if (p) out[p.key] ??= { kind: "hdl", name: port.name, dir: port.dir };
      }
      return out;
    }
    for (const l of ios) {
      // The pin with that label first; an alias (SDA = A4) only when no pin has it.
      const p = cfgPins.find((q) => q.label === l.pin) ?? cfgPins.find((q) => q.ioPin === l.pin || q.chipPin === l.pin);
      if (p && !out[p.key]) out[p.key] = { kind: "io", name: l.name, role: l.role, type: l.type };
    }
    for (const [key, fn] of Object.entries(pinChoices.assigned)) {
      // Older choices of gpio/adc/pwm never reached the program; only bus reservations count.
      if (rolesFor([fn]).some((r) => r.id === "bus") && cfgPins.some((p) => p.key === key)) out[key] ??= { kind: "bus", fn };
    }
    return out;
  }, [isFpga, code, ios, cfgPins, pinChoices.assigned]);
  // Conflicts: one chip pin used twice (A4 and its alias SDA), or one bus signal twice.
  const pinFn = (p: CfgPin, u: PinUse): string =>
    u.kind === "bus" ? u.fn : u.kind === "io" ? (rolesFor(p.functions).find((r) => r.id === u.role)?.fn ?? "gpio") : "gpio";
  const conflicts = useMemo(() => {
    const assignedFns: Record<string, string> = {};
    for (const p of cfgPins) {
      const u = usage[p.key];
      if (u) assignedFns[p.key] = pinFn(p, u);
    }
    const chipOf = new Map(cfgPins.map((p) => [p.key, p.chipPin]));
    return findConflicts(assignedFns, (k) => chipOf.get(k));
  }, [cfgPins, usage]);
  const partnersOf = (key: string) => {
    const me = cfgPins.find((p) => p.key === key);
    const mine = me && usage[key] ? pinFn(me, usage[key]) : null;
    return cfgPins
      .filter((p) => p.key !== key && conflicts.has(p.key) && me && (p.chipPin === me.chipPin || (usage[p.key] && pinFn(p, usage[p.key] as PinUse) === mine)))
      .map((p) => p.label);
  };
  const takenNamesFor = (key: string) => {
    const pin = cfgPins.find((p) => p.key === key)?.ioPin;
    return ios.filter((l) => l.pin !== pin).map((l) => l.name);
  };
  const writeChanges = (nextCode: string | null, nextPins: PinChoices | null) => {
    if (project) {
      let next = project;
      if (nextCode !== null && activeFile) next = writeFile(next, activeFile, nextCode);
      if (nextPins && pinFile) next = writeFile(next, pinFile, pinChoicesText(nextPins));
      if (next !== project) updateProject(next);
      return;
    }
    if (nextCode !== null) setSource(nextCode === template ? null : nextCode);
    if (nextPins) {
      const withBoard = { ...nextPins, board: effectiveBoard ?? undefined };
      setScratchPins(withBoard);
      writeScratchPins(withBoard);
    }
  };
  const withoutReservation = (key: string): PinChoices | null => {
    if (!(key in pinChoices.assigned)) return null;
    const assigned = { ...pinChoices.assigned };
    delete assigned[key];
    return { ...pinChoices, assigned };
  };
  const applyPin = (key: string, role: IoRole, name: string) => {
    const p = cfgPins.find((q) => q.key === key);
    if (!p?.ioPin || !chip) return;
    writeChanges(setIo(code, name, ioType(role, chip.name), p.ioPin), withoutReservation(key));
  };
  const reservePin = (key: string, fn: string) => {
    const p = cfgPins.find((q) => q.key === key);
    const nextCode = p?.ioPin && usage[key]?.kind === "io" ? removeIo(code, p.ioPin) : null;
    writeChanges(nextCode, { ...pinChoices, assigned: { ...pinChoices.assigned, [key]: fn } });
  };
  const releasePin = (key: string) => {
    const p = cfgPins.find((q) => q.key === key);
    const u = usage[key];
    if (u?.kind === "io" && p?.ioPin) writeChanges(removeIo(code, p.ioPin), withoutReservation(key));
    else writeChanges(null, withoutReservation(key));
  };
  const selectedCfg = cfgPins.find((p) => p.key === selected) ?? null;
  const selectedPin = pins.find((p) => p.label === (selectedCfg?.label ?? selected)) ?? null;
  const isMcuFile = !!board && (!project || activeDevice?.kind === "mcu" || activeDevice?.kind === "fpga");
  const isPlcFile = isPlc(code);
  const hasErrors = diagnostics.some((d) => d.severity === "error");

  const chooseBoard = (name: string) => {
    setBoardName(name);
    setSelected(null);
    setPlayback(null);
    setSource((s) => (s === null || s === template ? null : retarget(s, name)));
  };

  // A device with no board (PLC, robot, host computer) has a module to edit and run too.
  const canEdit = board ? !!chip : !!(project && activeFile?.endsWith(".neuron"));
  const canRun = !!board || canEdit;
  // Any other file of a project (manifest, lab JSON) opens as plain text; the lab's own files are read only.
  const textFile = !board && !!project && !!activeFile && !activeFile.endsWith(".neuron");
  const generated = textFile && /(^|\/)(system\.[a-z]+\.json|[a-z0-9_]+\.pins\.json)$/.test(activeFile ?? "");

  const run = async () => {
    if (!canRun) return;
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
    setPlayback({ endNs: r.end_ns });
  };

  // The run plays in real time on the status bar clock (updated every 100 ms, so the
  // editor does not re-render every frame), then reports that it finished.
  useEffect(() => {
    if (!playback) return;
    let frame = 0;
    let last = performance.now();
    let shown = -Infinity;
    let ns = 0;
    const tick = (now: number) => {
      ns = Math.min(ns + Math.min((now - last) * 1e6, 100_000_000), playback.endNs);
      last = now;
      const done = ns >= playback.endNs;
      if (done || now - shown > 100) {
        shown = now;
        setSimNs(ns);
      }
      if (done) {
        setOutput((o) => `${o}\n${t("run.finished", { seconds: playback.endNs / 1e9 })}`);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playback, t]);

  const stop = () => setPlayback(null);

  // A problem row opens its file at the line (S7).
  const openProblem = (path: string, line: number, col: number) => {
    if (project && path !== activeFile && project.files[path] !== undefined) setActiveFile(path);
    setTab("code");
    setReveal((r) => ({ line, col, n: (r?.n ?? 0) + 1 }));
  };

  // Plain summary of a run: how often each output changed.
  const summary = (events: { kind: string; name: string; value: string; t_ns: number }[]) => {
    const counts = new Map<string, number>();
    for (const e of events) if (e.kind === "OUT") counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
    const lines = [...counts].map(([name, n]) => t("run.changed", { name, count: n }));
    // A robot program: each move with its target and the time it starts.
    const moves = events
      .filter((e) => e.kind === "MOVE")
      .map((e) => t("run.moved", { seconds: (e.t_ns / 1e9).toFixed(1), kind: e.name, target: e.value }));
    return [t("run.ranFor", { seconds: RUN_NS / 1e9 }), ...lines, ...moves].join("\n");
  };

  const visibleBoards = (targets?.boards ?? []).filter(
    (b) => b.name.includes(query.toLowerCase()) || b.chip.includes(query.toLowerCase()),
  );

  // Simple mode hides notes that only matter with a timing model or other expert setup.
  const shownDiagnostics = details ? diagnostics : diagnostics.filter((d) => !EXPERT_NOTES.has(d.code));
  const problems = [
    ...shownDiagnostics.map((d) => d.rendered || `${d.code} ${d.file || file}:${d.start.line}:${d.start.col} ${d.message}`),
    ...[...conflicts].map((key) => `${key}: ${t("pins.conflictWith", { pins: partnersOf(key).join(", ") })}`),
  ];
  const errorCount = shownDiagnostics.filter((d) => d.severity === "error").length + conflicts.size;
  const warningCount = shownDiagnostics.length - shownDiagnostics.filter((d) => d.severity === "error").length;
  const tabs = (["code", "pins", "io"] as const).filter((id) => id === "code" || (id === "io" ? isPlcFile : isMcuFile && !isPlcFile));

  const tp = useTranslations("shell.palette");
  // The palette calls the latest `run` (it reads the program of this render).
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });
  const tabKey = tabs.join(",");
  const commands = useMemo<Command[]>(() => {
    const g = tp("groups.editor");
    return [
      playback
        ? { id: "ide.stop", group: g, title: t("run.stop"), icon: "stop", run: () => setPlayback(null) }
        : { id: "ide.run", group: g, title: t("run.run"), icon: "play", run: () => void runRef.current(), keywords: "simulate start ejecutar" },
      ...(tabKey.split(",") as Tab[]).map(
        (id): Command => ({ id: `ide.tab.${id}`, group: g, title: `${t("show")}: ${t(`tabs.${id}`)}`, icon: TAB_ICON[id], run: () => setTab(id) }),
      ),
      { id: "ide.problems", group: g, title: `${t("show")}: ${t("bottom.problems")}`, icon: "warning", run: () => setBottom("problems") },
      { id: "ide.serial", group: g, title: `${t("show")}: ${t("bottom.serial")}`, icon: "terminal", run: () => setBottom("serial") },
    ];
  }, [tp, t, playback, tabKey]);
  useCommands("ide", commands);

  const crumbs = project
    ? [{ label: tx("projects"), href: "/projects" }, { label: project.name }]
    : [{ label: t("scratch") }, ...(board ? [{ label: friendlyName(board.name) }] : [])];

  return (
    <div className={styles.frame}>
    <AppHeader current="editor" projectId={project?.id ?? projectId} crumbs={crumbs} />
    <div
      className={styles.shell}
      // minmax(0, 1fr): the editor area may shrink below its content, so resizing a side
      // panel never pushes the bottom panel out of the window.
      style={{ gridTemplateColumns: `${RAIL}px ${sideW}px minmax(0, 1fr) ${propsW}px`, gridTemplateRows: `minmax(0, 1fr) ${bottomH}px ${STATUS}px` }}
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
      <Splitter axis="y" value={bottomH} min={80} max={520} invert onChange={setBottomH} label={t("splitter.bottom")} style={{ bottom: STATUS + bottomH - 3, left: RAIL }} />

      <aside className={styles.side} aria-label={project ? tx("title") : t("side.boards")}>
        <PanelHeader title={projectId ? (rail === "devices" ? tx("devices") : tx("title")) : rail === "devices" ? t("side.boards") : t("side.scratchFiles")} />
        <div className={styles.sideBody}>
        {missing && (
          <div className={styles.missing}>
            <p role="alert">
              <Icon name="warning" size={16} /> {tx("noProject")}
            </p>
            <Link href="/projects" className="btn-primary" style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 6, textDecoration: "none" }}>
              <Icon name="chevronLeft" size={14} /> {tx("projects")}
            </Link>
          </div>
        )}
        {project && targets && (
          <>
            <p className={styles.projectName}>
              <Icon name="files" size={14} />
              {project.name}
            </p>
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
        {projectId && !missing && !(project && targets) && <p className={styles.muted}>{t("loading")}</p>}
        {!projectId && rail === "files" && (
          <>
            <ul className={styles.tree}>
              <li>
                <button className={styles.treeItem} aria-current="true" onClick={() => setTab("code")}>
                  <strong>{t("side.scratchFile")}</strong>
                </button>
              </li>
            </ul>
            <p className={styles.muted}>{t("side.scratchHint")}</p>
            <p className={styles.muted}>{t("side.pickBoard")}</p>
            <Link href="/projects" className={styles.systemLink}>
              {t("side.scratchProjects")}
            </Link>
          </>
        )}
        {!projectId && rail === "devices" && (
          <>
        <span className={styles.searchWrap}>
          <Icon name="search" size={14} />
          <input
            className={styles.search}
            placeholder={t("side.search")}
            aria-label={t("side.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </span>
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
              style={{ ["--kind" as string]: `var(--color-device-${b.kind === "fpga" ? "fpga" : "mcu"})` }}
            >
              <Icon name={b.kind === "fpga" ? "fpga" : "mcu"} size={16} className={styles.boardIcon} />
              <span className={styles.boardText}>
                <span>{friendlyName(b.name)}</span>
                {details && (
                  <>
                    <span className={`mono ${styles.muted}`}>
                      {b.chip}
                    </span>
                    <span className={level === "cycle" ? styles.badgeCycle : styles.badgeProgram}>
                      {t(`side.sim.${level}`)}
                    </span>
                  </>
                )}
              </span>
              {b.name === board?.name && <Icon name="check" size={14} className={styles.boardCheck} />}
            </button>
          );
        })}
          </div>
        ))}
          </>
        )}
        </div>
      </aside>

      <section className={styles.main} aria-label={t("tabs.label")}>
        <div className={styles.tabs} role="tablist">
          {tabs.map((id) => (
            <button key={id} className={styles.tab} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              <Icon name={TAB_ICON[id]} size={14} />
              {t(`tabs.${id}`)}
            </button>
          ))}
          <span style={{ flex: 1 }} />
          <span className={styles.tabTools}>
            {board && (
              <Badge dot={`var(--color-device-${board.kind === "fpga" ? "fpga" : "mcu"})`}>{friendlyName(board.name)}</Badge>
            )}
            {generated && <Badge>{t("run.generated")}</Badge>}
            {playback ? (
              <Button size="sm" variant="danger" icon="stop" onClick={stop}>
                {t("run.stop")}
              </Button>
            ) : (
              <Button size="sm" variant="primary" icon="play" onClick={() => void run()} disabled={!canRun}>
                {t("run.run")}
              </Button>
            )}
          </span>
        </div>
        <div className={styles.panel} role="tabpanel">
          {isPlcFile && tab === "io" && (
            <PlcMonitor file={file} code={code} context={context} onOutput={(text) => setOutput(text)} />
          )}
          {canEdit && (tab === "code" || (!isMcuFile && !(isPlcFile && tab === "io"))) && (!project || activeFile) && (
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
          {textFile && activeFile && (
            <CodeEditor
              file={activeFile}
              value={code}
              plain
              readOnly={generated}
              onChange={(text) => {
                if (project && project.files[activeFile] !== text) updateProject(writeFile(project, activeFile, text));
              }}
              onDiagnostics={setDiagnostics}
              ariaLabel={t("run.editor", { file: activeFile })}
            />
          )}
          {board && chip && tab === "pins" && (
            <PinConfigurator
              svgUrl={diagram?.svg}
              title={diagram?.title ?? friendlyName(board.name)}
              pins={cfgPins}
              usage={usage}
              conflicts={conflicts}
              partnersOf={partnersOf}
              takenNamesFor={takenNamesFor}
              selected={selected}
              onSelect={setSelected}
              chip={chip.name}
              fpga={isFpga}
              file={file}
              details={details}
              onApply={applyPin}
              onReserve={reservePin}
              onRemove={releasePin}
            />
          )}
        </div>
      </section>
      <aside className={styles.props} aria-label={t("props.title")}>
        <PanelHeader title={t("props.title")} />
        <div className={styles.propsBody}>
        {selectedPin && (
          <section className={styles.propGroup}>
            <h3 className={styles.heading}>{t("props.pin")}</h3>
            <dl className={styles.propGrid}>
              <dt>{t("pins.label")}</dt>
              <dd>
                <strong>{selectedPin.label}</strong>
              </dd>
              {details && (
                <>
                  <dt>{t("pins.chipPin")}</dt>
                  <dd className="mono">{selectedPin.chipPin}</dd>
                </>
              )}
            </dl>
            <p className={styles.fnList}>
              {[...new Set(selectedPin.functions.map((f) => (details ? f : t(`pins.fn.${functionKey(f)}`))))].map((f) => (
                <span key={f} className={styles.fn}>
                  {f}
                </span>
              ))}
            </p>
          </section>
        )}
        {board && chip ? (
          <section className={styles.propGroup}>
            <h3 className={styles.heading}>{t("props.board")}</h3>
            <p className={styles.propTitle}>
              <Icon name={board.kind === "fpga" ? "fpga" : "mcu"} size={16} />
              <strong>{friendlyName(board.name)}</strong>
            </p>
            <dl className={styles.propGrid}>
              <dt>{t("props.voltage")}</dt>
              <dd>{board.voltageMv ? `${board.voltageMv / 1000} V` : "—"}</dd>
              {details && (
                <>
                  <dt>{t("side.chip")}</dt>
                  <dd className="mono">
                    {chip.name} ({chip.arch})
                  </dd>
                  <dt>{t("props.clock")}</dt>
                  <dd className="mono">{fmtHz(board.sysclkHz ?? board.crystalHz)}</dd>
                  <dt>{t("props.flash")}</dt>
                  <dd className="mono">{fmtBytes(chip.flashBytes)}</dd>
                  <dt>{t("props.ram")}</dt>
                  <dd className="mono">{fmtBytes(chip.ramBytes)}</dd>
                  <dt>{t("props.runtime")}</dt>
                  <dd className="mono">{board.runtime ?? "—"}</dd>
                  <dt>{t("props.programmer")}</dt>
                  <dd className="mono">{board.programmer ?? "—"}</dd>
                  <dt>{t("props.trust")}</dt>
                  <dd>{board.trust ?? "—"}</dd>
                </>
              )}
            </dl>
            {details && (
              <>
                <h3 className={styles.heading}>{t("props.peripherals")}</h3>
                <p className={styles.fnList}>
                  {chip.peripherals.map((p) => (
                    <span key={p.name} className={styles.fn}>
                      {p.name}
                    </span>
                  ))}
                </p>
                {board.note && <p className={styles.muted}>{board.note}</p>}
              </>
            )}
          </section>
        ) : (
          <p className={styles.muted}>{t("props.none")}</p>
        )}
        </div>
      </aside>

      <section className={styles.bottom} aria-label={t("bottom.label")}>
        <div className={styles.tabs} role="tablist">
          {(["output", "problems", "serial"] as const).map((b) => (
            <button key={b} className={styles.tab} role="tab" aria-selected={bottom === b} onClick={() => setBottom(b)}>
              <Icon name={b === "output" ? "terminal" : b === "problems" ? "warning" : "signal"} size={14} />
              {t(`bottom.${b}`)}
              {b === "problems" && problems.length > 0 && <span className={styles.tabCount} data-error={errorCount > 0}>{problems.length}</span>}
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
                      <td className="mono">{cfgPins.find((p) => p.key === label)?.label ?? label}</td>
                      <td data-severity="error">{t("pins.conflictWith", { pins: partnersOf(label).join(", ") })}</td>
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
        <button type="button" className={styles.statusItem} onClick={() => setBottom("problems")} aria-label={t("status.problems", { errors: errorCount, warnings: warningCount })}>
          <span data-severity={errorCount > 0 ? "error" : undefined}>
            <Icon name="error" size={13} />
            {errorCount}
          </span>
          <span data-severity={warningCount > 0 ? "warning" : undefined}>
            <Icon name="warning" size={13} />
            {warningCount}
          </span>
        </button>
        <span className={styles.statusItem}>
          <Icon name={board?.kind === "fpga" ? "fpga" : "mcu"} size={13} />
          {board ? friendlyName(board.name) : "—"}
        </span>
        <span className={styles.statusItem} data-live={!!playback}>
          <span className={styles.statusDot} />
          {playback ? t("run.running") : t("status.simulated")}
        </span>
        <span style={{ flex: 1 }} />
        {project && (
          <span className={styles.statusItem}>
            <Icon name={saving ? "clock" : "check"} size={13} />
            {saving ? tx("saving") : tx("saved")}
          </span>
        )}
        {project && activeFile && <span className={`mono ${styles.statusItem}`}>{activeFile}</span>}
        <span className={`mono num ${styles.statusItem}`}>
          <Icon name="clock" size={13} />
          {(simNs / 1e9).toFixed(2)} s
        </span>
      </footer>
    </div>
    </div>
  );
}

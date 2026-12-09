"use client";

// The 3D lab bench of a project (spec lab-bench): take any device or part from the
// library, place it on the bench, wire it to a pin and run the system. The system
// diagram is the same project seen as blocks (same files).
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { runFiles } from "@/compiler/client";
import { AppHeader } from "@/components/shell/AppHeader";
import { Icon, type IconName } from "@/components/Icon";
import { Alert, Badge, Button, ButtonLink, IconButton, PanelHeader, Segmented, TextField } from "@/components/ui";
import {
  BENCH,
  SENSORS,
  benchText,
  ioNameFor,
  isSensor,
  library,
  moveItem,
  panelId,
  parseBench,
  partRole,
  pinsFor,
  placeAll,
  portNodes,
  removeItem,
  withPanelInputs,
  type BenchItem,
  type LibraryEntry,
  type LibraryGroup,
} from "@/lib/bench";
import { useCommands, type Command } from "@/lib/commands";
import { newLabSpace } from "@/lib/labSpace";
import { poseAt } from "@/lib/robotPose";
import { loadBoardModel, loadDeviceModels, type BoardModel, type DeviceModel } from "@/lib/models";
import { PARTS, PART_PINS, POT_MAX, addPart, addWire, driverOf, parseParts, partValueAt, partsText, press, removePart, scenarios, type Action, type Part, type PartKind } from "@/lib/parts";
import { ioType, parseIo, setIo } from "@/lib/pinRoles";
import { deviceFile } from "@/lib/layout";
import { PROPS, PROP_MAX, PROP_MIN, PROP_SHAPES, addProp, parseProps, propHalf, propsText, removeProp, updateProp, type Prop, type PropShape } from "@/lib/props";
import { addDevice, freeDeviceId, getProject, saveProject, toIdent, writeFile, type DeviceKind, type Project, type ProjectDevice } from "@/lib/projects";
import { devicePorts } from "@/lib/system";
import { simulateSystem, valueAt, type Runner, type SimResult } from "@/lib/systemSim";
import { boardPins, friendlyName, loadTargets, type TargetIndex } from "@/lib/targets";
import { BenchScene, type Cable, type SceneDevice, type SceneProp, type ScenePart } from "./BenchScene";
import styles from "./bench.module.css";

const SIM_NS = 30_000_000_000;
const GROUPS: LibraryGroup[] = ["boards", "controllers", "inputs", "outputs", "sensors", "props"];
const PROP_ICON: Record<PropShape, IconName> = { box: "cube", cylinder: "layers", sphere: "circle" };
const KIND_ICON: Record<DeviceKind, IconName> = { mcu: "mcu", fpga: "fpga", plc: "plc", robot: "robot", host: "host" };
const PART_ICON: Record<PartKind, IconName> = {
  led: "sun",
  button: "circle",
  switch: "sliders",
  pot: "restart",
  buzzer: "signal",
  limit: "stop",
  temp: "clock",
  light: "sun",
  distance: "signal",
  relay: "layers",
  motor: "cube",
};

const realRunner: Runner = async (files, endNs, scenario) => {
  const r = await runFiles(files, endNs, scenario);
  return r.ok ? { ok: true, events: r.events } : { ok: false, message: r.error.message };
};

const isOn = (v: string | null) => v !== null && v !== "false" && v !== "0";

export function BenchView({ projectId }: { projectId: string }) {
  const t = useTranslations("bench");
  const tk = useTranslations("system.parts.kind");
  const tp = useTranslations("shell.palette");
  const tx = useTranslations("explorer");
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [targets, setTargets] = useState<TargetIndex | null>(null);
  const [missing, setMissing] = useState(false);
  const [models, setModels] = useState<Record<string, BoardModel | null>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, BenchItem>>({});
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [sim, setSim] = useState<SimResult | null>(null);
  const [simT, setSimT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [running, setRunning] = useState(false);
  const [actions, setActions] = useState<Action[]>([]);
  const [wireTo, setWireTo] = useState<{ device: string; pin: string }>({ device: "", pin: "" });
  const [fitKey, setFitKey] = useState(0);
  // Device manifest -> its own model (robot arm, PLC bench); `null` until loaded.
  const [kits, setKits] = useState<Record<string, DeviceModel> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void getProject(projectId).then((p) => (p ? setProject(p) : setMissing(true)));
    void loadTargets().then(setTargets);
    void loadDeviceModels().then(setKits);
  }, [projectId]);

  const update = (next: Project) => {
    setProject(next);
    setSaving(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveProject(next).then(() => setSaving(false)), 400);
  };

  // The board a device runs on (a manifest may name one).
  const boardOf = (d: ProjectDevice) => {
    const name = targets?.devices.find((m) => m.name === d.type)?.target ?? d.type;
    return targets?.boards.find((b) => b.name === name) ?? null;
  };

  // Board models of the devices on the bench.
  const boardNames = useMemo(
    () => [...new Set((project?.devices ?? []).map((d) => targets?.devices.find((m) => m.name === d.type)?.target ?? d.type))],
    [project, targets],
  );
  useEffect(() => {
    let alive = true;
    for (const b of boardNames) {
      if (b in models) continue;
      void loadBoardModel(b).then((m) => alive && setModels((all) => ({ ...all, [b]: m })));
    }
    return () => {
      alive = false;
    };
  }, [boardNames, models]);

  // Plays the simulation in real time.
  useEffect(() => {
    if (!playing || !sim) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) * 1e6;
      last = now;
      setSimT((v) => {
        const next = Math.min(v + dt, sim.endNs);
        if (next >= sim.endNs) setPlaying(false);
        return next;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, sim]);

  const parts = useMemo(() => parseParts(project?.files[PARTS]), [project]);
  const bench = useMemo(() => parseBench(project?.files[BENCH]), [project]);
  const devices = useMemo(() => project?.devices ?? [], [project]);
  const propsFile = useMemo(() => parseProps(project?.files[PROPS]), [project]);
  // Half extents of devices drawn with a model of their own and of props, for the layout.
  const halfOf = useMemo(() => {
    const byId = new Map(devices.map((d) => [d.id, kits?.[d.type]?.size] as const));
    const propById = new Map(propsFile.props.map((p) => [p.id, propHalf(p)] as const));
    return (id: string): [number, number] | undefined => {
      const pr = propById.get(id);
      if (pr) return pr;
      const s = byId.get(id);
      return s ? [s[0] / 2, s[1] / 2] : undefined;
    };
  }, [devices, kits, propsFile]);
  const placed = useMemo(
    () => ({ ...placeAll(bench, devices.map((d) => d.id), [...parts.parts.map((p) => p.id), ...propsFile.props.map((p) => p.id)], halfOf), ...draft }),
    [bench, devices, parts, propsFile, draft, halfOf],
  );
  // Port -> model node of each device with its own model (stable during a run).
  const kitNodes = useMemo(() => {
    const out: Record<string, Record<string, string>> = {};
    if (!project || !kits) return out;
    for (const d of devices) {
      const kit = kits[d.type];
      if (kit) out[d.id] = portNodes(devicePorts(project, d), project.files[deviceFile(d.id)] ?? "", kit);
    }
    return out;
  }, [project, devices, kits]);
  const lib = useMemo(() => (targets ? library(targets) : []), [targets]);

  /** Pins of a device a part can plug into: board pins, or the PLC/robot ports. */
  const pinsOf = (d: ProjectDevice): { label: string; port: string | null; functions: string[] }[] => {
    if (!project) return [];
    const b = boardOf(d);
    const chip = b ? targets?.chips.find((c) => c.name === b.chip) : undefined;
    const ios = parseIo(project.files[deviceFile(d.id)] ?? "");
    if (b && chip && b.kind === "mcu") return boardPins(b, chip).map((p) => ({ ...p, port: ios.find((l) => l.pin === p.label)?.name ?? null }));
    return devicePorts(project, d).map((p) => ({ label: p.name, port: p.name, functions: p.direction === "in" ? ["in"] : ["out"] }));
  };

  /** Value of a part now: what the user set (sources) or what drives it (outputs). */
  const partValue = (id: string): string | null => {
    const part = parts.parts.find((q) => q.id === id);
    if (!part) return null;
    if (PART_PINS[part.kind].pin === "out") return partValueAt(actions, id, simT);
    const d = driverOf(parts, id);
    return d && sim ? valueAt(sim.events[d.device], d.port, simT) : null;
  };

  const wireOf = (id: string) => parts.wires.find((w) => w.from.node === id || w.to.node === id) ?? null;
  const pinOfPort = (deviceId: string, port: string) => {
    const src = project?.files[deviceFile(deviceId)] ?? "";
    return parseIo(src).find((l) => l.name === port)?.pin ?? port;
  };

  // ------------------------------------------------------------------ editing
  const savePlace = (id: string, it: BenchItem) => {
    if (!project) return;
    update(writeFile(project, BENCH, benchText(moveItem({ ...bench, items: placed }, id, it, halfOfProp(id)))));
  };

  /** Half extents of a prop, so it stays whole on the table; `undefined` for other items. */
  const halfOfProp = (id: string) => {
    const p = propsFile.props.find((q) => q.id === id);
    return p ? propHalf(p) : undefined;
  };

  /** Changes the shape or a dimension of a prop and keeps it whole on the table. */
  const editProp = (id: string, patch: Partial<Omit<Prop, "id">>) => {
    if (!project) return;
    const file = updateProp(propsFile, id, patch);
    const p = file.props.find((q) => q.id === id);
    let next = writeFile(project, PROPS, propsText(file));
    const it = placed[id];
    if (p && it) next = writeFile(next, BENCH, benchText(moveItem({ ...bench, items: placed }, id, it, propHalf(p))));
    update(next);
  };

  const add = (entry: LibraryEntry, at?: { x: number; z: number }) => {
    if (!project || !targets) return;
    const ids = [...devices.map((d) => d.id), ...parts.parts.map((p) => p.id), ...propsFile.props.map((p) => p.id)];
    let next = project;
    let id: string;
    let newProp: Prop | undefined;
    if (entry.what === "device") {
      const base = toIdent(entry.kind === "mcu" ? (entry.type.split("_")[0] ?? "mcu") : entry.kind);
      // Free in the project, not reserved, and different from every part (they share the bench).
      let candidate = freeDeviceId(project, base);
      for (let i = 2; ids.includes(candidate); i++) candidate = freeDeviceId(project, `${base}${i}`);
      id = candidate;
      next = addDevice(next, { id, kind: entry.kind, type: entry.type }, targets);
    } else if (entry.what === "part") {
      // Its block in the diagram view: a grid of four per row under the devices.
      const n = parts.parts.length;
      const withPart = addPart(parts, entry.part, ids, 60 + (n % 4) * 300, 380 + Math.floor(n / 4) * 150);
      id = withPart.parts.at(-1)?.id ?? entry.part;
      next = writeFile(next, PARTS, partsText(withPart));
    } else {
      // A prop has no block in the diagram: only its shape and size file (B-R13).
      const withProp = addProp(propsFile, entry.shape, ids);
      newProp = withProp.props.at(-1);
      id = newProp?.id ?? entry.shape;
      next = writeFile(next, PROPS, propsText(withProp));
    }
    const newKit = entry.what === "device" ? kits?.[entry.type]?.size : undefined;
    const spots = placeAll(
      { ...bench, items: placed },
      [...devices.map((d) => d.id), ...(entry.what === "device" ? [id] : [])],
      [...parts.parts.map((p) => p.id), ...propsFile.props.map((p) => p.id), ...(entry.what === "device" ? [] : [id])],
      (x) => (x === id ? (newProp ? propHalf(newProp) : newKit ? [newKit[0] / 2, newKit[1] / 2] : undefined) : halfOf(x)),
    );
    const spot = at ? { x: at.x, z: at.z, rot: 0 } : (spots[id] ?? { x: 0, z: 0, rot: 0 });
    next = writeFile(next, BENCH, benchText(moveItem({ ...bench, items: spots }, id, spot, newProp ? propHalf(newProp) : undefined)));
    update(next);
    setSelected(id);
    setSim(null);
    // A click puts the item on a free spot, maybe out of view: frame the bench again.
    // A drop puts it where the user is looking, so the camera stays.
    if (!at) setFitKey((k) => k + 1);
  };

  const removeSelected = () => {
    if (!project || !selected) return;
    const isPart = parts.parts.some((p) => p.id === selected);
    if (!isPart && !propsFile.props.some((p) => p.id === selected)) return;
    let next = isPart ? writeFile(project, PARTS, partsText(removePart(parts, selected))) : writeFile(project, PROPS, propsText(removeProp(propsFile, selected)));
    next = writeFile(next, BENCH, benchText(removeItem({ ...bench, items: placed }, selected)));
    update(next);
    setSelected(null);
  };

  const rotateSelected = (deg: number) => {
    const it = selected ? placed[selected] : undefined;
    if (selected && it) savePlace(selected, { ...it, rot: it.rot + deg });
  };

  const nudge = (dx: number, dz: number) => {
    const it = selected ? placed[selected] : undefined;
    if (selected && it) savePlace(selected, { ...it, x: it.x + dx, z: it.z + dz });
  };

  /** Wires a part to a device pin, writing the pin's `io` line when it has none (B-R5). */
  const connect = (part: Part, deviceId: string, pin: string) => {
    if (!project) return;
    const d = devices.find((x) => x.id === deviceId);
    if (!d) return;
    const path = deviceFile(d.id);
    const src = project.files[path] ?? "";
    let next = project;
    const option = pinsOf(d).find((p) => p.label === pin);
    let port = option?.port ?? null;
    if (!port) {
      const chip = boardOf(d)?.chip ?? "";
      port = ioNameFor(part.id, parseIo(src).map((l) => l.name));
      next = writeFile(next, path, setIo(src, port, ioType(partRole(part.kind), chip), pin));
    }
    const out = PART_PINS[part.kind].pin === "out";
    const wire = out ? { from: { node: part.id, port: "out" }, to: { node: d.id, port } } : { from: { node: d.id, port }, to: { node: part.id, port: "in" } };
    const cleared = { ...parts, wires: parts.wires.filter((w) => w.from.node !== part.id && w.to.node !== part.id) };
    next = writeFile(next, PARTS, partsText(addWire(cleared, wire)));
    update(next);
    setSim(null);
  };

  const disconnect = (partId: string) => {
    if (!project) return;
    update(writeFile(project, PARTS, partsText({ ...parts, wires: parts.wires.filter((w) => w.from.node !== partId && w.to.node !== partId) })));
    setSim(null);
  };

  // ------------------------------------------------------------------ running
  const sensorStart = (): Action[] =>
    parts.parts.filter((p) => isSensor(p.kind)).map((p) => ({ t_ns: 0, part: p.id, value: String(SENSORS[p.kind as "temp"].toCode(SENSORS[p.kind as "temp"].initial)) }));

  const simulate = async () => {
    if (!project) return;
    setRunning(true);
    setPlaying(false);
    const start = sensorStart();
    setActions(start);
    const r = await simulateSystem(project, SIM_NS, realRunner, withPanelInputs(scenarios(parts, start), start));
    setSim(r);
    setSimT(0);
    setRunning(false);
    setPlaying(true);
  };

  // An action during the run: recorded at the current time; the run is redone from the
  // start with every action so far (deterministic, as in the diagram).
  const act = async (more: Action[]) => {
    if (!project) return;
    const next = [...actions, ...more].sort((a, b) => a.t_ns - b.t_ns);
    setActions(next);
    setSim(await simulateSystem(project, SIM_NS, realRunner, withPanelInputs(scenarios(parts, next), next)));
  };

  /** Value of a device input now: its panel switch, or the part wired to it. */
  const inputOn = (deviceId: string, port: string): boolean => {
    const own = partValueAt(actions, panelId(deviceId, port), simT);
    if (own !== null) return isOn(own);
    const w = parts.wires.find((x) => x.to.node === deviceId && x.to.port === port);
    return w ? isOn(partValueAt(actions, w.from.node, simT)) : false;
  };

  /** Flips a switch on a device's own panel during the run (B-R6 v2). */
  const flipPanel = (deviceId: string, port: string) => {
    if (!sim) return;
    void act([{ t_ns: simT, part: panelId(deviceId, port), value: inputOn(deviceId, port) ? "false" : "true" }]);
  };
  /** A push button of a device's panel: pressed, then released (B-R11). */
  const pushPanel = (deviceId: string, port: string) => {
    if (sim) void act(press(panelId(deviceId, port), simT));
  };
  const flipPanelNode = (deviceId: string, node: string) => {
    const port = Object.entries(kitNodes[deviceId] ?? {}).find(([, n]) => n === node)?.[0];
    if (!port) return;
    if (node.startsWith("btn_")) pushPanel(deviceId, port);
    else flipPanel(deviceId, port);
  };

  const use = (id: string) => {
    const part = parts.parts.find((p) => p.id === id);
    if (!part || !sim) return;
    if (part.kind === "button") void act(press(id, simT));
    if (part.kind === "switch" || part.kind === "limit") void act([{ t_ns: simT, part: id, value: partValueAt(actions, id, simT) === "true" ? "false" : "true" }]);
  };

  // Keyboard equivalents of the 3D view (B-R9).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target;
      if ((el instanceof Element && el.closest("input, select, textarea, [contenteditable]")) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "f" || e.key === "F") {
        setFitKey((k) => k + 1);
        return;
      }
      if (!selected) return;
      const step = e.shiftKey ? 0.05 : 0.01;
      const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const m = moves[e.key];
      if (m) {
        e.preventDefault();
        nudge(m[0], m[1]);
      } else if (e.key === "r" || e.key === "R") rotateSelected(e.shiftKey ? -15 : 15);
      else if (e.key === "Delete" || e.key === "Backspace") removeSelected();
      else if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /** An empty workspace for `/lab`; the current one stays in Projects. */
  const startNewSpace = async () => {
    if (!targets) return;
    const p = await newLabSpace(t("workspaceName"), targets);
    router.push(`/lab?project=${encodeURIComponent(p.id)}`);
  };

  const commands = useMemo<Command[]>(
    () => [
      { id: "bench.run", group: tp("groups.lab"), title: t("run"), icon: "play", run: () => document.getElementById("bench-run")?.click() },
      { id: "bench.diagram", group: tp("groups.lab"), title: t("viewDiagram"), icon: "system", run: () => router.push(`/lab?project=${encodeURIComponent(projectId)}&view=diagram`) },
    ],
    [t, tp, router, projectId],
  );
  useCommands("bench", commands);

  if (missing) {
    return (
      <div className={styles.frame}>
        <AppHeader current="lab" />
        <div className={styles.center}>
          <Alert tone="error">{tx("noProject")}</Alert>
          <ButtonLink href="/projects" icon="chevronLeft">
            {tx("projects")}
          </ButtonLink>
        </div>
      </div>
    );
  }
  if (!project || !targets) return <p className={styles.center}>{t("loading")}</p>;

  // ------------------------------------------------------------------ scene data
  /** Node -> on for a device's own model during the run: lamps of outputs, switches of inputs. */
  const kitOn = (d: ProjectDevice, nodes: Record<string, string>): Record<string, boolean> => {
    if (!sim) return {};
    const dir = new Map(devicePorts(project, d).map((p) => [p.name, p.direction]));
    const on: Record<string, boolean> = {};
    for (const [port, node] of Object.entries(nodes)) {
      if (dir.get(port) === "out") on[node] = isOn(valueAt(sim.events[d.id], port, simT));
      else if (dir.get(port) === "in") on[node] = inputOn(d.id, port);
    }
    return on;
  };
  const sceneDevices: SceneDevice[] = devices.map((d) => {
    const kit = kits ? (kits[d.type] ?? null) : undefined;
    const nodes = kitNodes[d.id] ?? {};
    return {
      id: d.id,
      device: d,
      // The board model of an MCU or FPGA, or of a host computer that has one (Pi 5).
      model: models[boardOf(d)?.name ?? targets.devices.find((m) => m.name === d.type)?.target ?? d.type],
      pins: kit ? Object.keys(nodes) : pinsOf(d).map((p) => p.label),
      at: placed[d.id] ?? { x: 0, z: 0, rot: 0 },
      kit: kit ? { model: kit, nodes, on: kitOn(d, nodes), pose: kit.kind === "robot" ? poseAt(sim?.events[d.id], simT) : undefined } : kit,
    };
  });
  const sceneParts: ScenePart[] = parts.parts.map((p) => ({ id: p.id, part: p, value: sim ? partValue(p.id) : null, at: placed[p.id] ?? { x: 0, z: 0, rot: 0 } }));
  const partIds = new Set(parts.parts.map((p) => p.id));
  const cables: Cable[] = parts.wires.flatMap((w, i) => {
    const fromPart = partIds.has(w.from.node);
    const part = fromPart ? w.from.node : w.to.node;
    const device = fromPart ? w.to.node : w.from.node;
    const port = fromPart ? w.to.port : w.from.port;
    if (!devices.some((d) => d.id === device)) return [];
    // A cable lights only for a digital high; analog levels show on the part and in the inspector.
    const kind = parts.parts.find((p) => p.id === part)?.kind;
    const digital = kind !== undefined && partRole(kind) !== "analog";
    return [{ key: `w${i}`, part, device, pin: pinOfPort(device, port), on: sim && digital ? isOn(partValue(part)) : false }];
  });

  const sceneProps: SceneProp[] = propsFile.props.map((p) => ({ id: p.id, prop: p, at: placed[p.id] ?? { x: 0, z: 0, rot: 0 } }));
  const selProp = propsFile.props.find((p) => p.id === selected) ?? null;
  const selPart = parts.parts.find((p) => p.id === selected) ?? null;
  const selDevice = devices.find((d) => d.id === selected) ?? null;
  const selKit = selDevice ? (kits?.[selDevice.type] ?? null) : null;
  // The ports of the selected device that sit on a switch or a lamp of its panel.
  const selPanel =
    selDevice && selKit
      ? devicePorts(project, selDevice).flatMap((p) => {
          const node = kitNodes[selDevice.id]?.[p.name];
          return node && node !== selKit.plug && (p.direction === "in" || p.direction === "out") ? [{ port: p.name, node, dir: p.direction }] : [];
        })
      : [];
  const hoveredPart = parts.parts.find((p) => p.id === hover);
  const hoveredProp = propsFile.props.find((p) => p.id === hover);
  const hovered = hover ? (hoveredPart ? tk(hoveredPart.kind) : hoveredProp ? t(`prop.${hoveredProp.shape}`) : friendlyName(devices.find((d) => d.id === hover)?.type ?? "")) : null;

  const q = query.trim().toLowerCase();
  const entryName = (e: LibraryEntry) => (e.what === "device" ? friendlyName(e.type) : e.what === "part" ? tk(e.part) : t(`prop.${e.shape}`));
  const entryId = (e: LibraryEntry) => (e.what === "device" ? e.type : e.what === "part" ? e.part : e.shape);
  const entryIcon = (e: LibraryEntry): IconName => (e.what === "device" ? KIND_ICON[e.kind] : e.what === "part" ? PART_ICON[e.part] : PROP_ICON[e.shape]);
  const shown = lib.filter((e) => !q || entryName(e).toLowerCase().includes(q) || entryId(e).includes(q));

  return (
    <div className={styles.frame}>
      <AppHeader
        current="lab"
        projectId={project.id}
        crumbs={[
          { label: tx("projects"), href: "/projects" },
          { label: project.name, href: `/ide?project=${encodeURIComponent(project.id)}` },
          { label: t("title") },
        ]}
      />
      <div className={styles.toolbar} role="toolbar" aria-label={t("toolbar")}>
        <Segmented
          label={t("view")}
          value="bench"
          onChange={(v) => v === "diagram" && router.push(`/lab?project=${encodeURIComponent(project.id)}&view=diagram`)}
          options={[
            { value: "bench", label: t("viewBench"), icon: "cube" },
            { value: "diagram", label: t("viewDiagram"), icon: "system" },
          ]}
        />
        <span className={styles.hint}>
          <Icon name="info" size={14} />
          {sim ? t("hintRun") : t("hintEdit")}
        </span>
        <span style={{ flex: 1 }} />
        <Button size="sm" variant="ghost" icon="plus" onClick={() => void startNewSpace()}>
          {t("newWorkspace")}
        </Button>
        <ButtonLink size="sm" variant="ghost" href="/lab?demo=1" icon="layers">
          {t("demoScenes")}
        </ButtonLink>
        <span className={styles.muted}>
          <Icon name={saving ? "clock" : "check"} size={13} />
          {saving ? tx("saving") : tx("saved")}
        </span>
        {sim && (
          <>
            <span className={`mono num ${styles.clock}`}>{(simT / 1e9).toFixed(2)} s</span>
            <IconButton icon={playing ? "pause" : "play"} label={playing ? t("pause") : t("resume")} onClick={() => (simT >= sim.endNs ? (setSimT(0), setPlaying(true)) : setPlaying(!playing))} />
            <Button size="sm" icon="stop" variant="ghost" onClick={() => setSim(null)}>
              {t("stop")}
            </Button>
          </>
        )}
        <IconButton icon="fit" label={t("fitView")} onClick={() => setFitKey((k) => k + 1)} />
        <Button id="bench-run" size="sm" variant="primary" icon="play" busy={running} disabled={running || devices.length === 0} onClick={() => void simulate()}>
          {sim ? t("rerun") : t("run")}
        </Button>
      </div>

      <div className={styles.body}>
        <aside className={styles.library} aria-label={t("library")}>
          <PanelHeader title={t("library")} />
          <div className={styles.libSearch}>
            <TextField label={t("search")} size="md" icon="search" placeholder={t("searchPlaceholder")} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className={styles.libList}>
            {GROUPS.map((g) => {
              const items = shown.filter((e) => e.group === g);
              if (items.length === 0) return null;
              return (
                <section key={g}>
                  <h3 className={styles.groupTitle}>{t(`group.${g}`)}</h3>
                  <ul>
                    {items.map((e) => (
                      <li key={e.key}>
                        <button
                          type="button"
                          className={styles.libItem}
                          draggable
                          onDragStart={(ev) => {
                            ev.dataTransfer.setData("application/x-synapse-library", e.key);
                            ev.dataTransfer.effectAllowed = "copy";
                          }}
                          onClick={() => add(e)}
                          aria-label={t("addItem", { name: entryName(e) })}
                          style={{ ["--kind" as string]: e.what === "device" ? `var(--color-device-${e.kind})` : "var(--color-text-tertiary)" }}
                        >
                          <span className={styles.libIcon}>
                            <Icon name={entryIcon(e)} size={16} />
                          </span>
                          <span className={styles.libName}>{entryName(e)}</span>
                          <Icon name="plus" size={14} className={styles.libAdd} />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </aside>

        <section className={styles.viewport} aria-label={t("canvas")}>
          <BenchScene
            devices={sceneDevices}
            parts={sceneParts}
            props={sceneProps}
            cables={cables}
            selected={selected}
            onSelect={setSelected}
            onHover={setHover}
            onMove={(id, x, z) => setDraft((d) => ({ ...d, [id]: { ...(placed[id] ?? { x: 0, z: 0, rot: 0 }), x, z } }))}
            onMoveEnd={(id) => {
              const it = draft[id];
              if (it) savePlace(id, it);
              setDraft((d) => {
                const n = { ...d };
                delete n[id];
                return n;
              });
            }}
            onUse={use}
            onUseDevice={flipPanelNode}
            onDrop={(key, x, z) => {
              const e = lib.find((l) => l.key === key);
              if (e) add(e, { x, z });
            }}
            live={!!sim}
            label={t("canvas")}
            fitKey={fitKey}
            overlay={
              <>
                {hovered && <span className={styles.tip}>{hovered}</span>}
                {devices.length === 0 && parts.parts.length === 0 && propsFile.props.length === 0 && (
                  <div className={styles.emptyBench}>
                    <Icon name="cube" size={22} />
                    <strong>{t("emptyTitle")}</strong>
                    <span>{t("emptyBody")}</span>
                  </div>
                )}
                {sim && sim.errors.length > 0 && (
                  <div className={styles.errors}>
                    <Alert tone="error" title={t("runErrors")}>
                      {sim.errors.map((er) => `${er.device}: ${er.message}`).join("\n")}
                    </Alert>
                  </div>
                )}
              </>
            }
          />
        </section>

        <aside className={styles.inspector} aria-label={t("inspector")} aria-live="polite">
          <PanelHeader title={t("inspector")} />
          <div className={styles.inspBody}>
            {!selPart && !selDevice && !selProp && (
              <div className={styles.inspEmpty}>
                <p>{t("selectHint")}</p>
                {(devices.length > 0 || parts.parts.length > 0 || propsFile.props.length > 0) && (
                  <>
                    <h3 className={styles.sectionTitle}>{t("onBench")}</h3>
                    <ul className={styles.wireList}>
                      {[...devices.map((d) => ({ id: d.id, label: friendlyName(d.type), icon: KIND_ICON[d.kind] })), ...parts.parts.map((p) => ({ id: p.id, label: tk(p.kind), icon: PART_ICON[p.kind] })), ...propsFile.props.map((p) => ({ id: p.id, label: t(`prop.${p.shape}`), icon: PROP_ICON[p.shape] }))].map((it) => (
                        <li key={it.id}>
                          <button type="button" onClick={() => setSelected(it.id)}>
                            <Icon name={it.icon} size={14} />
                            <span className="mono">{it.id}</span>
                            <span className={styles.muted}>{it.label}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <dl className={styles.keys}>
                  <dt>{t("keys.move")}</dt>
                  <dd>
                    <kbd>←</kbd>
                    <kbd>→</kbd>
                    <kbd>↑</kbd>
                    <kbd>↓</kbd>
                  </dd>
                  <dt>{t("keys.rotate")}</dt>
                  <dd>
                    <kbd>R</kbd>
                  </dd>
                  <dt>{t("keys.remove")}</dt>
                  <dd>
                    <kbd>Delete</kbd>
                  </dd>
                  <dt>{t("keys.fit")}</dt>
                  <dd>
                    <kbd>F</kbd>
                  </dd>
                  <dt>{t("keys.pan")}</dt>
                  <dd>
                    <kbd>W</kbd>
                    <kbd>A</kbd>
                    <kbd>S</kbd>
                    <kbd>D</kbd>
                  </dd>
                  <dt>{t("keys.orbit")}</dt>
                  <dd>{t("keys.orbitHow")}</dd>
                  <dt>{t("keys.zoom")}</dt>
                  <dd>{t("keys.zoomHow")}</dd>
                </dl>
              </div>
            )}

            {selDevice && (
              <>
                <div className={styles.itemHead}>
                  <Icon name={KIND_ICON[selDevice.kind]} size={18} />
                  <div>
                    <strong className="mono">{selDevice.id}</strong>
                    <span>{friendlyName(selDevice.type)}</span>
                  </div>
                </div>
                <div className={styles.row}>
                  <Button size="sm" icon="restart" onClick={() => rotateSelected(90)}>
                    {t("rotate")}
                  </Button>
                  <ButtonLink size="sm" href={`/ide?project=${encodeURIComponent(project.id)}`} icon="code">
                    {t("openCode")}
                  </ButtonLink>
                </div>
                {selKit && <p className={styles.note}>{t("modelOf", { title: t.has(`model.${selKit.id}`) ? t(`model.${selKit.id}`) : selKit.title })}</p>}
                {selKit && selPanel.length > 0 && (
                  <section className={sim ? styles.live : undefined}>
                    <h3 className={styles.sectionTitle}>{t("panelTitle")}</h3>
                    <p className={styles.note}>{sim ? t("panelHint") : t("panelRunFirst")}</p>
                    <ul className={styles.panelList}>
                      {selPanel.map(({ port, node, dir }) => {
                        const on = sim ? (dir === "in" ? inputOn(selDevice.id, port) : isOn(valueAt(sim.events[selDevice.id], port, simT))) : false;
                        const word = on ? t("on") : t("off");
                        const push = node.startsWith("btn_");
                        return (
                          <li key={port}>
                            <span className="mono">{port}</span>
                            <span className={styles.muted}>
                              {push ? t("panelButton", { n: node.replace(/^btn_/, "").toUpperCase() }) : t(dir === "in" ? "panelSwitch" : "panelLamp", { n: node.replace(/^(sw_|pilot_)/, "") })}
                            </span>
                            {dir === "in" && push ? (
                              <Button size="sm" variant={on ? "primary" : "secondary"} icon="circle" disabled={!sim} onClick={() => pushPanel(selDevice.id, port)}>
                                {t("press")}
                              </Button>
                            ) : dir === "in" ? (
                              <Button size="sm" variant={on ? "primary" : "secondary"} icon="sliders" disabled={!sim} onClick={() => flipPanel(selDevice.id, port)}>
                                {word}
                              </Button>
                            ) : (
                              <span className={styles.state} data-on={on}>
                                <Icon name={on ? "success" : "circle"} size={14} />
                                {word}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
                <h3 className={styles.sectionTitle}>{t("wiredParts")}</h3>
                {parts.wires.filter((w) => w.from.node === selDevice.id || w.to.node === selDevice.id).length === 0 ? (
                  <p className={styles.note}>{t("noWires")}</p>
                ) : (
                  <ul className={styles.wireList}>
                    {parts.wires
                      .filter((w) => w.from.node === selDevice.id || w.to.node === selDevice.id)
                      .map((w, i) => {
                        const partId = w.from.node === selDevice.id ? w.to.node : w.from.node;
                        const port = w.from.node === selDevice.id ? w.from.port : w.to.port;
                        return (
                          <li key={i}>
                            <button type="button" onClick={() => setSelected(partId)}>
                              <span className="mono">{pinOfPort(selDevice.id, port)}</span>
                              <span>{partId}</span>
                              <span className={styles.muted}>{port}</span>
                            </button>
                          </li>
                        );
                      })}
                  </ul>
                )}
              </>
            )}

            {selProp && <PropPanel prop={selProp} onChange={(patch) => editProp(selProp.id, patch)} onRotate={() => rotateSelected(90)} onRemove={removeSelected} />}

            {selPart && (
              <PartPanel
                part={selPart}
                devices={devices}
                pinsOf={pinsOf}
                wire={wireOf(selPart.id)}
                pinOfPort={pinOfPort}
                wireTo={wireTo}
                setWireTo={setWireTo}
                onConnect={(d, p) => connect(selPart, d, p)}
                onDisconnect={() => disconnect(selPart.id)}
                onRotate={() => rotateSelected(90)}
                onRemove={removeSelected}
                live={!!sim}
                value={partValue(selPart.id)}
                onAct={(v) => void act([{ t_ns: simT, part: selPart.id, value: v }])}
                onPress={() => void act(press(selPart.id, simT))}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

/** One dimension in millimetres: typed freely, applied (and kept inside the limits) on Enter or blur. */
function Dim({ label, value, onCommit }: { label: string; value: number; onCommit: (mm: number) => void }) {
  const [text, setText] = useState(String(value));
  const commit = () => {
    const n = Number(text);
    if (text.trim() === "" || !Number.isFinite(n)) return setText(String(value));
    const mm = Math.min(PROP_MAX, Math.max(PROP_MIN, Math.round(n)));
    setText(String(mm));
    if (mm !== value) onCommit(mm);
  };
  return (
    <TextField
      size="md"
      type="number"
      inputMode="numeric"
      min={PROP_MIN}
      max={PROP_MAX}
      step={1}
      label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  );
}

/** The inspector of a prop: its shape and dimensions (lab-bench B-R13). */
function PropPanel({ prop, onChange, onRotate, onRemove }: { prop: Prop; onChange: (patch: Partial<Omit<Prop, "id">>) => void; onRotate: () => void; onRemove: () => void }) {
  const t = useTranslations("bench");
  // The key makes a field start again from the stored value when the shape or the size changes.
  const k = (n: string, v: number) => `${prop.id}-${prop.shape}-${n}-${v}`;
  return (
    <>
      <div className={styles.itemHead}>
        <Icon name={PROP_ICON[prop.shape]} size={18} />
        <div>
          <strong className="mono">{prop.id}</strong>
          <span>{t(`prop.${prop.shape}`)}</span>
        </div>
      </div>
      <Segmented
        label={t("prop.shape")}
        value={prop.shape}
        onChange={(shape) => onChange({ shape })}
        options={PROP_SHAPES.map((s) => ({ value: s, label: t(`prop.${s}`), icon: PROP_ICON[s] }))}
      />
      <div className={styles.fields}>
        {prop.shape === "box" ? (
          <>
            <Dim key={k("w", prop.w)} label={t("prop.width")} value={prop.w} onCommit={(w) => onChange({ w })} />
            <Dim key={k("d", prop.d)} label={t("prop.depth")} value={prop.d} onCommit={(d) => onChange({ d })} />
            <Dim key={k("h", prop.h)} label={t("prop.height")} value={prop.h} onCommit={(h) => onChange({ h })} />
          </>
        ) : (
          <>
            <Dim key={k("w", prop.w)} label={t("prop.diameter")} value={prop.w} onCommit={(w) => onChange({ w })} />
            {prop.shape === "cylinder" && <Dim key={k("h", prop.h)} label={t("prop.height")} value={prop.h} onCommit={(h) => onChange({ h })} />}
          </>
        )}
      </div>
      <p className={styles.note}>{t("prop.limits", { min: PROP_MIN, max: PROP_MAX })}</p>
      <div className={styles.row}>
        <Button size="sm" icon="restart" onClick={onRotate}>
          {t("rotate")}
        </Button>
        <Button size="sm" variant="danger" icon="trash" onClick={onRemove}>
          {t("remove")}
        </Button>
      </div>
    </>
  );
}

function PartPanel({
  part,
  devices,
  pinsOf,
  wire,
  pinOfPort,
  wireTo,
  setWireTo,
  onConnect,
  onDisconnect,
  onRotate,
  onRemove,
  live,
  value,
  onAct,
  onPress,
}: {
  part: Part;
  devices: ProjectDevice[];
  pinsOf: (d: ProjectDevice) => { label: string; port: string | null; functions: string[] }[];
  wire: { from: { node: string; port: string }; to: { node: string; port: string } } | null;
  pinOfPort: (device: string, port: string) => string;
  wireTo: { device: string; pin: string };
  setWireTo: (w: { device: string; pin: string }) => void;
  onConnect: (device: string, pin: string) => void;
  onDisconnect: () => void;
  onRotate: () => void;
  onRemove: () => void;
  live: boolean;
  value: string | null;
  onAct: (value: string) => void;
  onPress: () => void;
}) {
  const t = useTranslations("bench");
  const tk = useTranslations("system.parts.kind");
  const source = PART_PINS[part.kind].pin === "out";
  const device = devices.find((d) => d.id === wireTo.device) ?? devices[0] ?? null;
  const options = device
    ? pinsOf(device).filter((p) => {
        if (device.kind !== "mcu") return source ? p.functions.includes("in") : p.functions.includes("out");
        return pinsFor(part.kind, [{ label: p.label, chipPin: p.label, functions: p.functions }]).length > 0;
      })
    : [];
  // Default: a free pin that is not a serial line (D0/D1 talk to the PC on most boards).
  const serial = (o: { functions: string[] }) => o.functions.some((f) => /^(uart|usart|lpuart|uarte|sercom)/.test(f));
  const pin = options.some((o) => o.label === wireTo.pin)
    ? wireTo.pin
    : (options.find((o) => !o.port && !serial(o))?.label ?? options.find((o) => !o.port)?.label ?? options[0]?.label ?? "");
  const wiredDevice = wire ? (source ? wire.to.node : wire.from.node) : null;
  const wiredPort = wire ? (source ? wire.to.port : wire.from.port) : null;
  const sensor = isSensor(part.kind) ? SENSORS[part.kind] : null;
  const code = value !== null && /^\d+$/.test(value) ? Number(value) : null;

  return (
    <>
      <div className={styles.itemHead}>
        <Icon name={PART_ICON[part.kind]} size={18} />
        <div>
          <strong className="mono">{part.id}</strong>
          <span>{tk(part.kind)}</span>
        </div>
        {wire ? <Badge tone="accent" icon="link">{t("wired")}</Badge> : <Badge tone="warning" icon="warning">{t("notWired")}</Badge>}
      </div>
      <p className={styles.note}>{t(`about.${part.kind}`)}</p>

      {live && (
        <section className={styles.live}>
          <h3 className={styles.sectionTitle}>{t("liveTitle")}</h3>
          {part.kind === "button" && (
            <Button variant="primary" icon="circle" onClick={onPress}>
              {t("press")}
            </Button>
          )}
          {(part.kind === "switch" || part.kind === "limit") && (
            <Button variant={isOn(value) ? "primary" : "secondary"} icon="sliders" onClick={() => onAct(isOn(value) ? "false" : "true")}>
              {isOn(value) ? t("on") : t("off")}
            </Button>
          )}
          {part.kind === "pot" && (
            <label className={styles.slider}>
              <span>{t("knob")}</span>
              <span className="mono num">{code ?? 0}</span>
              <input type="range" min={0} max={POT_MAX} value={code ?? 0} onChange={(e) => onAct(e.target.value)} />
            </label>
          )}
          {sensor && (
            <label className={styles.slider}>
              <span>{t(`env.${part.kind}`)}</span>
              <span className="mono num">
                {(code === null ? sensor.initial : sensor.fromCode(code)).toFixed(sensor.step < 1 ? 1 : 0)} {sensor.unit}
              </span>
              <input
                type="range"
                min={sensor.min}
                max={sensor.max}
                step={sensor.step}
                value={code === null ? sensor.initial : sensor.fromCode(code)}
                onChange={(e) => onAct(String(sensor.toCode(Number(e.target.value))))}
              />
              <span className={styles.note}>{t("adcReads", { code: code ?? sensor.toCode(sensor.initial) })}</span>
            </label>
          )}
          {!source && (
            <p className={styles.state} data-on={isOn(value)}>
              <Icon name={isOn(value) ? "success" : "circle"} size={16} />
              {isOn(value) ? t("on") : t("off")}
            </p>
          )}
        </section>
      )}

      <section>
        <h3 className={styles.sectionTitle}>{t("wiring")}</h3>
        {wire && wiredDevice && wiredPort ? (
          <div className={styles.wired}>
            <span>
              <Icon name="link" size={14} />
              {t("wiredTo", { device: wiredDevice, pin: pinOfPort(wiredDevice, wiredPort), port: wiredPort })}
            </span>
            <Button size="sm" variant="ghost" icon="close" onClick={onDisconnect}>
              {t("disconnect")}
            </Button>
          </div>
        ) : devices.length === 0 ? (
          <p className={styles.note}>{t("noDevices")}</p>
        ) : (
          <div className={styles.connect}>
            <label>
              <span>{t("device")}</span>
              <select value={device?.id ?? ""} onChange={(e) => setWireTo({ device: e.target.value, pin: "" })}>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.id} · {friendlyName(d.type)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t("pin")}</span>
              <select value={pin} onChange={(e) => setWireTo({ device: device?.id ?? "", pin: e.target.value })}>
                {options.map((o) => (
                  <option key={o.label} value={o.label}>
                    {o.label}
                    {o.port ? ` · ${o.port}` : ` · ${t("free")}`}
                  </option>
                ))}
              </select>
            </label>
            {device && pin && !options.find((o) => o.label === pin)?.port && device.kind === "mcu" && (
              <p className={styles.note}>{t("willAddIo", { pin, file: deviceFile(device.id) })}</p>
            )}
            <Button size="sm" variant="primary" icon="link" disabled={!device || !pin} onClick={() => device && onConnect(device.id, pin)}>
              {t("connect")}
            </Button>
          </div>
        )}
      </section>

      <div className={styles.row}>
        <Button size="sm" icon="restart" onClick={onRotate}>
          {t("rotate")}
        </Button>
        <Button size="sm" variant="danger" icon="trash" onClick={onRemove}>
          {t("remove")}
        </Button>
      </div>
      {!live && <p className={styles.note}>{t("runFirst")}</p>}
    </>
  );
}

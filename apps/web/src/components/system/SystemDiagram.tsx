"use client";

// System diagram (P-R6): devices as blocks with their ports, wires between ports as
// links. Drawing a wire asks for the medium, period and latency budget and writes a
// `link` line in system.neuron; moving a block writes system.layout.json. Temporary
// look; the final design comes from Figma.
import "@xyflow/react/dist/style.css";
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type EdgeChangeset,
  type NodeChangeset,
  type Node,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { getProject, saveProject, writeFile, type Project, type ProjectDevice } from "@/lib/projects";
import {
  CELL,
  LAYOUT,
  commonMedia,
  devicePorts,
  layoutText,
  parseLayout,
  parseLinks,
  setLinks,
  type Link as SysLink,
  type Port,
} from "@/lib/system";
import { loadTargets, friendlyName, type TargetIndex } from "@/lib/targets";
import { runFiles } from "@/compiler/client";
import { useDetails } from "@/lib/details";
import { useTheme } from "@/lib/theme";
import { AppHeader } from "@/components/shell/AppHeader";
import { Button, ButtonLink, Segmented } from "@/components/ui";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { linkValueAt, simulateSystem, valueAt, type Runner, type SimResult } from "@/lib/systemSim";
import styles from "./system.module.css";
import { PartNode, type PartData } from "./PartNode";
import {
  PARTS,
  PART_PINS,
  addPart,
  addWire,
  driverOf,
  parseParts,
  partValueAt,
  partsText,
  press,
  removePart,
  scenarios,
  type Action,
  type PartKind,
} from "@/lib/parts";

interface DeviceData extends Record<string, unknown> {
  device: ProjectDevice;
  ports: Port[];
  kindLabel: string;
  typeLabel: string;
  /** Port -> value during a simulation ("true", "false", a number), or absent. */
  values: Record<string, string | null>;
  /** Ports with a link, as `in:<port>` / `out:<port>`. */
  connected: string[];
}

const SIM_NS = 30_000_000_000; // each simulation covers 30 s, time to play with the components

const isOn = (v: string | null | undefined) => v !== null && v !== undefined && v !== "false" && v !== "0";

/** A dot and a word, so the state never relies on colour alone. */
function PortValue({ v }: { v: string | null | undefined }) {
  if (v === null || v === undefined) return null;
  const word = v === "true" ? "on" : v === "false" ? "off" : v;
  return (
    <span className={styles.value} data-on={isOn(v)}>
      <Icon name={isOn(v) ? "success" : "circle"} size={11} />
      {word}
    </span>
  );
}

const realRunner: Runner = async (files, endNs, scenario) => {
  const r = await runFiles(files, endNs, scenario);
  return r.ok ? { ok: true, events: r.events } : { ok: false, message: r.error.message };
};

/** Speed presets of the simple link dialog: period and latency budget. */
const SPEEDS = { fast: ["10 ms", "20 ms"], normal: ["50 ms", "100 ms"], slow: ["200 ms", "400 ms"] } as const;

const KIND_COLOR: Record<string, string> = {
  mcu: "var(--color-device-mcu)",
  plc: "var(--color-device-plc)",
  fpga: "var(--color-device-fpga)",
  robot: "var(--color-device-robot)",
  host: "var(--color-device-host)",
};

function DeviceNode({ data, selected }: NodeProps<Node<DeviceData>>) {
  const { device, ports, kindLabel, typeLabel, values, connected } = data;
  const ins = ports.filter((p) => p.direction !== "out");
  const outs = ports.filter((p) => p.direction !== "in");
  const rows = Math.max(ins.length, outs.length, 1);
  return (
    <div
      className={`${styles.node} ${selected ? styles.nodeSelected : ""}`}
      style={{ ["--kind-color" as string]: KIND_COLOR[device.kind] ?? "var(--color-text-secondary)" }}
    >
      <div className={styles.nodeTitle}>
        <strong>{device.id}</strong>
        <span>{kindLabel}</span>
      </div>
      <div className={styles.nodeType}>{typeLabel}</div>
      <div className={styles.ports} style={{ height: rows * 22 }}>
        {ins.map((p, i) => (
          <div key={`in-${p.name}`} className={styles.portIn} style={{ top: i * 22 }}>
            <Handle type="target" position={Position.Left} id={p.name} className={styles.handle} data-connected={connected.includes(`in:${p.name}`)}>
              {connected.includes(`in:${p.name}`) ? <Icon name="check" size={10} /> : null}
            </Handle>
            {p.name} <PortValue v={values[p.name]} />
          </div>
        ))}
        {outs.map((p, i) => (
          <div key={`out-${p.name}`} className={styles.portOut} style={{ top: i * 22 }}>
            <PortValue v={values[p.name]} /> {p.name}
            <Handle type="source" position={Position.Right} id={p.name} className={styles.handle} data-connected={connected.includes(`out:${p.name}`)}>
              {connected.includes(`out:${p.name}`) ? <Icon name="check" size={10} /> : null}
            </Handle>
          </div>
        ))}
      </div>
    </div>
  );
}

const nodeTypes = { device: DeviceNode, part: PartNode } as unknown as NodeTypes;

interface Pending {
  connection: Connection;
  medium: string;
  every: string;
  within: string;
}

export function SystemDiagram({ projectId }: { projectId: string }) {
  const t = useTranslations("system");
  const tb = useTranslations("bench");
  const tx = useTranslations("explorer");
  const tk = useTranslations("projects.kinds");
  const theme = useTheme();
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [targets, setTargets] = useState<TargetIndex | null>(null);
  const [missing, setMissing] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedEdges, setSelectedEdges] = useState<Set<string>>(new Set());
  const details = useDetails();
  const [sim, setSim] = useState<SimResult | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [simT, setSimT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<keyof typeof SPEEDS>("normal");
  const [actions, setActions] = useState<Action[]>([]);

  // Plays the simulation in real time.
  useEffect(() => {
    if (!playing || !sim) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) * 1e6;
      last = now;
      setSimT((t) => {
        const next = Math.min(t + dt, sim.endNs);
        if (next >= sim.endNs) setPlaying(false);
        return next;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, sim]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void getProject(projectId).then((p) => (p ? setProject(p) : setMissing(true)));
    void loadTargets().then(setTargets);
  }, [projectId]);

  const update = (next: Project) => {
    setProject(next);
    setSaving(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveProject(next).then(() => setSaving(false)), 400);
  };

  const cell = project?.files[CELL] ?? "";
  const links = useMemo(() => parseLinks(cell), [cell]);
  const layout = useMemo(() => parseLayout(project?.files[LAYOUT]), [project]);
  const parts = useMemo(() => parseParts(project?.files[PARTS]), [project]);

  /** Values of a device's ports at the current simulation time. */
  function portValues(id: string): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    if (!sim) return out;
    for (const e of sim.events[id] ?? []) if (e.kind === "OUT") out[e.name] = valueAt(sim.events[id], e.name, simT);
    links.forEach((l, i) => {
      if (l.to.device === id) out[l.to.port] = linkValueAt(sim.deliveries, i, simT);
    });
    for (const w of parts.wires) if (w.to.node === id) out[w.to.port] = partValueAt(actions, w.from.node, simT);
    return out;
  }

  /** Value of a component: what the user set (outputs) or what drives it (inputs). */
  function partValue(id: string): string | null {
    const part = parts.parts.find((q) => q.id === id);
    if (!part) return null;
    if (PART_PINS[part.kind].pin === "out") return partValueAt(actions, id, simT);
    const d = driverOf(parts, id);
    return d && sim ? valueAt(sim.events[d.device], d.port, simT) : null;
  }

  const nodes: Node[] = useMemo(
    () => [
      ...(project?.devices ?? []).map((d, i) => ({
        id: d.id,
        type: "device",
        position: layout.nodes[d.id] ?? { x: 80 + i * 280, y: 120 },
        data: {
          device: d,
          ports: project ? devicePorts(project, d) : [],
          kindLabel: tk(d.kind),
          typeLabel: details ? d.type : friendlyName(d.type),
          values: sim ? portValues(d.id) : {},
          connected: [
            ...links.flatMap((l) => [
              ...(l.from.device === d.id ? [`out:${l.from.port}`] : []),
              ...(l.to.device === d.id ? [`in:${l.to.port}`] : []),
            ]),
            ...parts.wires.flatMap((w) => [
              ...(w.from.node === d.id ? [`out:${w.from.port}`] : []),
              ...(w.to.node === d.id ? [`in:${w.to.port}`] : []),
            ]),
          ],
        },
        deletable: false,
      })),
      ...parts.parts.map((part) => ({
        id: part.id,
        type: "part",
        position: { x: part.x, y: part.y },
        data: {
          part,
          value: partValue(part.id),
          connected: parts.wires.some((w) => w.from.node === part.id || w.to.node === part.id),
          live: sim !== null,
          onPress: (id: string) => act(press(id, simT)),
          onToggle: (id: string) =>
            act([{ t_ns: simT, part: id, value: partValueAt(actions, id, simT) === "true" ? "false" : "true" }]),
          onPot: (id: string, v: number) => act([{ t_ns: simT, part: id, value: String(v) }]),
        } satisfies PartData,
      })),
    ],
    // portValues, partValue and act read sim, simT, links, parts and actions, which are listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, layout, tk, details, sim, simT, links, parts, actions],
  );

  const edges: Edge[] = useMemo(
    () =>
      links.map((l, i): Edge => ({
        id: `link-${i}`,
        source: l.from.device,
        sourceHandle: l.from.port,
        target: l.to.device,
        targetHandle: l.to.port,
        label: [l.medium, l.every && `every ${l.every}`, l.within && `≤ ${l.within}`].filter(Boolean).join(" · "),
        type: "step",
        animated: sim ? isOn(linkValueAt(sim.deliveries, i, simT)) : false,
        style: {
          stroke: sim
            ? isOn(linkValueAt(sim.deliveries, i, simT))
              ? "var(--color-signal-on)"
              : "var(--color-signal-off)"
            : selectedEdges.has(`link-${i}`)
              ? "var(--color-text-primary)"
              : "var(--color-text-secondary)",
          strokeWidth: selectedEdges.has(`link-${i}`) ? 3 : 1.5,
        },
        labelStyle: { fontFamily: "var(--font-code)", fontSize: 12, fill: "var(--color-text-primary)" },
        labelBgStyle: { fill: "var(--color-bg-app)" },
        labelBgPadding: [6, 3] as [number, number],
        selected: selectedEdges.has(`link-${i}`),
      })).concat(
        parts.wires.map((w, i): Edge => {
          const fromPart = parts.parts.some((q) => q.id === w.from.node);
          const v = fromPart
            ? partValueAt(actions, w.from.node, simT)
            : sim
              ? valueAt(sim.events[w.from.node], w.from.port, simT)
              : null;
          const id = `wire-${i}`;
          return {
            id,
            source: w.from.node,
            sourceHandle: w.from.port,
            target: w.to.node,
            targetHandle: w.to.port,
            label: "",
            type: "step",
            animated: false,
            style: {
              stroke: sim && isOn(v) ? "var(--color-signal-on)" : selectedEdges.has(id) ? "var(--color-text-primary)" : "var(--color-signal-off)",
              strokeWidth: selectedEdges.has(id) ? 3 : 1.5,
              strokeDasharray: "4 3",
            },
            labelStyle: {},
            labelBgStyle: {},
            labelBgPadding: [0, 0] as [number, number],
            selected: selectedEdges.has(id),
          };
        }),
      ),
    // partValueAt and valueAt read actions and sim, which are listed.
    [links, selectedEdges, sim, simT, parts, actions],
  );

  if (missing)
    return (
      <div style={{ padding: 24 }}>
        <p role="alert">△ {t("noProject")}</p>
        <Link href="/projects">← {t("backToProjects")}</Link>
      </div>
    );
  if (!project || !targets) return <p style={{ padding: 24 }}>{t("loading")}</p>;

  const kindOf = (id: string) => project.devices.find((d) => d.id === id)?.kind ?? "";
  const pendingMedia = pending
    ? commonMedia(targets.media, kindOf(pending.connection.source ?? ""), kindOf(pending.connection.target ?? ""))
    : [];

  const isPart = (id: string) => parts.parts.some((q) => q.id === id);
  const saveParts = (next: typeof parts) => update(writeFile(project, PARTS, partsText(next)));

  const onConnect = (c: Connection) => {
    if (!c.source || !c.target || !c.sourceHandle || !c.targetHandle || c.source === c.target) return;
    // A wire to or from a component is a direct connection, not a cell link.
    if (isPart(c.source) || isPart(c.target)) {
      saveParts(addWire(parts, { from: { node: c.source, port: c.sourceHandle }, to: { node: c.target, port: c.targetHandle } }));
      return;
    }
    const media = commonMedia(targets.media, kindOf(c.source), kindOf(c.target));
    setPending({ connection: c, medium: media[0]?.name ?? "", every: SPEEDS[speed][0], within: SPEEDS[speed][1] });
  };

  const addLink = () => {
    const c = pending?.connection;
    if (!pending || !c?.source || !c.target || !c.sourceHandle || !c.targetHandle || !pending.medium) return;
    const link: SysLink = {
      from: { device: c.source, port: c.sourceHandle },
      to: { device: c.target, port: c.targetHandle },
      medium: pending.medium,
      every: pending.every.trim() || null,
      within: pending.within.trim() || null,
    };
    update(writeFile(project, CELL, setLinks(cell, [...links, link])));
    setPending(null);
    setSim(null);
  };

  const removeEdges = (removed: Edge[]) => {
    const gone = new Set(removed.filter((e) => e.id.startsWith("link-")).map((e) => Number(e.id.slice(5))));
    const goneWires = new Set(removed.filter((e) => e.id.startsWith("wire-")).map((e) => Number(e.id.slice(5))));
    let next = project;
    if (gone.size) next = writeFile(next, CELL, setLinks(cell, links.filter((_, i) => !gone.has(i))));
    if (goneWires.size) next = writeFile(next, PARTS, partsText({ ...parts, wires: parts.wires.filter((_, i) => !goneWires.has(i)) }));
    update(next);
    setSelectedEdges(new Set());
  };

  const removeNodes = (removed: Node[]) => {
    let next = parts;
    for (const n of removed) if (isPart(n.id)) next = removePart(next, n.id);
    if (next !== parts) saveParts(next);
  };

  // Blocks follow the mouse while dragging; the layout file is updated as they move.
  const onNodesChange = (changes: NodeChangeset<Node>) => {
    let nodesNext = layout.nodes;
    let partsNext = parts;
    for (const c of changes.toArray()) {
      if (c.type !== "position" || !c.position) continue;
      const pos = { x: Math.round(c.position.x), y: Math.round(c.position.y) };
      if (isPart(c.id)) partsNext = { ...partsNext, parts: partsNext.parts.map((q) => (q.id === c.id ? { ...q, ...pos } : q)) };
      else nodesNext = { ...nodesNext, [c.id]: pos };
    }
    let next = project;
    if (nodesNext !== layout.nodes) next = writeFile(next, LAYOUT, layoutText({ ...layout, nodes: nodesNext }));
    if (partsNext !== parts) next = writeFile(next, PARTS, partsText(partsNext));
    if (next !== project) update(next);
  };

  const addComponent = (kind: PartKind) => {
    const taken = project.devices.map((d) => d.id);
    saveParts(addPart(parts, kind, taken, 80 + parts.parts.length * 40, 360 + (parts.parts.length % 3) * 40));
  };

  const onEdgesChange = (changes: EdgeChangeset<Edge>) => {
    let next = selectedEdges;
    for (const c of changes.toArray()) {
      if (c.type === "select") {
        next = new Set(next);
        if (c.selected) next.add(c.id);
        else next.delete(c.id);
      }
    }
    if (next !== selectedEdges) setSelectedEdges(next);
  };

  const simulate = async () => {
    setSimulating(true);
    setPlaying(false);
    setActions([]);
    const r = await simulateSystem(project, SIM_NS, realRunner);
    setSim(r);
    setSimT(0);
    setSimulating(false);
    setPlaying(true);
  };

  // A press, toggle or turn during the simulation: record it at the current time and
  // re-run from the start with every action so far (fast, and deterministic).
  async function act(more: Action[]) {
    if (!project) return;
    const next = [...actions, ...more].sort((a, b) => a.t_ns - b.t_ns);
    setActions(next);
    const r = await simulateSystem(project, SIM_NS, realRunner, scenarios(parts, next));
    setSim(r);
  }

  const linkName = (i: number) => {
    const l = links[i];
    return l ? `${l.from.device} → ${l.to.device}` : "";
  };

  const mediumLabel = (name: string) => (t.has(`media.${name}`) ? t(`media.${name}`) : name);

  const moveNode = (id: string, x: number, y: number) => {
    const next = { ...layout, nodes: { ...layout.nodes, [id]: { x: Math.round(x), y: Math.round(y) } } };
    update(writeFile(project, LAYOUT, layoutText(next)));
  };

  return (
    <div className={styles.page}>
      <AppHeader
        current="lab"
        projectId={project.id}
        crumbs={[
          { label: tx("projects"), href: "/projects" },
          { label: project.name, href: `/ide?project=${encodeURIComponent(project.id)}` },
          { label: tx("openSystem") },
        ]}
      />
      <div className={styles.toolbar} role="toolbar" aria-label={t("canvas")}>
        <Segmented
          label={tb("view")}
          value="diagram"
          onChange={(v) => v === "bench" && router.push(`/lab?project=${encodeURIComponent(project.id)}`)}
          options={[
            { value: "bench", label: tb("viewBench"), icon: "cube" },
            { value: "diagram", label: tb("viewDiagram"), icon: "system" },
          ]}
        />
        <ButtonLink href={`/ide?project=${encodeURIComponent(project.id)}`} size="sm" variant="ghost" icon="code">
          {t("backToCode")}
        </ButtonLink>
        <span className={styles.hint}>
          <Icon name="info" size={14} />
          {t("hint")}
        </span>
        <span style={{ flex: 1 }} />
        <span className={styles.muted}>
          <Icon name={saving ? "clock" : "check"} size={13} />
          {saving ? t("saving") : t("saved")}
        </span>
        <Button size="sm" variant="primary" icon="play" busy={simulating} onClick={() => void simulate()} disabled={simulating || project.devices.length === 0}>
          {simulating ? t("sim.running") : t("sim.run")}
        </Button>
      </div>
      <div className={styles.body}>
        <div className={styles.canvas} aria-label={t("canvas")}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onConnect={onConnect}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onEdgesDelete={removeEdges}
            onNodesDelete={removeNodes}
            onNodeDragStop={(_, n) => moveNode(n.id, n.position.x, n.position.y)}
            snapToGrid
            snapGrid={[20, 20]}
            fitView
            forceColorMode={theme}
            deleteKeyCode={["Delete", "Backspace"]}
          >
            <Background gap={20} />
            <MiniMap pannable zoomable />
            <Controls />
          </ReactFlow>
        </div>
        <aside className={styles.side}>
          {sim && (
            <section aria-label={t("sim.title")}>
              <h2 className={styles.heading}>{t("sim.title")}</h2>
              <div className={styles.simBar}>
                <button onClick={() => (simT >= sim.endNs ? (setSimT(0), setPlaying(true)) : setPlaying(!playing))}>
                  <Icon name={playing ? "pause" : "play"} size={14} />
                </button>
                <input
                  type="range"
                  min={0}
                  max={sim.endNs}
                  step={sim.endNs / 500}
                  value={simT}
                  aria-label={t("sim.time")}
                  onChange={(e) => {
                    setPlaying(false);
                    setSimT(Number(e.target.value));
                  }}
                />
                <span>{(simT / 1e9).toFixed(2)} s</span>
              </div>
              {sim.errors.map((e) => (
                <p key={e.device} role="alert" className={styles.problem}>
                  {t("sim.deviceFailed", { device: e.device })}
                  {details && <code> {e.message}</code>}
                </p>
              ))}
              {sim.overBudget.map((o) => (
                <p key={o.link} className={styles.problem}>
                  {t("sim.slow", { link: linkName(o.link), took: o.worstNs / 1e6, budget: o.budgetNs / 1e6 })}
                </p>
              ))}
              {sim.loops.length > 0 && <p className={styles.muted}>{t("sim.loop")}</p>}
              {sim.errors.length === 0 && sim.overBudget.length === 0 && <p className={styles.ok}>{t("sim.allGood")}</p>}
            </section>
          )}
          <h2 className={styles.heading}>{t("parts.title")}</h2>
          <div className={styles.palette}>
            {(["led", "button", "switch", "pot", "buzzer", "limit", "temp", "light", "distance", "relay", "motor"] as const).map((k) => (
              <button key={k} onClick={() => addComponent(k)}>
                + {t(`parts.kind.${k}`)}
              </button>
            ))}
          </div>
          <p className={styles.muted}>{t("parts.hint")}</p>
          <h2 className={styles.heading}>{t("links")}</h2>
          {links.length === 0 && <p className={styles.muted}>{t("noLinks")}</p>}
          <ul className={styles.list}>
            {links.map((l, i) => (
              <li key={i}>
                <code>
                  {l.from.device}.{l.from.port} → {l.to.device}.{l.to.port}
                </code>
                <span className={styles.muted}>
                  {mediumLabel(l.medium)}
                  {details && l.every ? ` · every ${l.every}` : ""}
                  {details && l.within ? ` · ≤ ${l.within}` : ""}
                </span>
                <button onClick={() => update(writeFile(project, CELL, setLinks(cell, links.filter((_, j) => j !== i))))}>
                  {t("remove")}
                </button>
              </li>
            ))}
          </ul>
          {details && (
            <>
              <h2 className={styles.heading}>{CELL}</h2>
              <pre className={styles.code}>{cell || t("noCell")}</pre>
            </>
          )}
          {!cell && !details && <p className={styles.muted}>{t("noCell")}</p>}
          <p className={styles.muted}>{t("simNote")}</p>
        </aside>
      </div>

      {pending && (
        <div role="dialog" aria-modal="true" aria-labelledby="link-title" className={styles.dialog}>
          <div className={styles.dialogBody}>
            <h2 id="link-title">{t("newLink")}</h2>
            <p>
              <code>
                {pending.connection.source}.{pending.connection.sourceHandle} → {pending.connection.target}.
                {pending.connection.targetHandle}
              </code>
            </p>
            {pendingMedia.length === 0 ? (
              <p role="alert">{t("noMedium")}</p>
            ) : (
              <label className={styles.field}>
                {t("medium")}
                <select value={pending.medium} onChange={(e) => setPending({ ...pending, medium: e.target.value })}>
                  {pendingMedia.map((m) => (
                    <option key={m.name} value={m.name}>
                      {mediumLabel(m.name)}
                      {details && m.eventDriven ? ` (${t("eventDriven")})` : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {details ? (
              <>
                <label className={styles.field}>
                  {t("every")}
                  <input value={pending.every} onChange={(e) => setPending({ ...pending, every: e.target.value })} />
                </label>
                <label className={styles.field}>
                  {t("within")}
                  <input value={pending.within} onChange={(e) => setPending({ ...pending, within: e.target.value })} />
                </label>
              </>
            ) : (
              <fieldset className={styles.field}>
                <legend>{t("speed.title")}</legend>
                {(Object.keys(SPEEDS) as (keyof typeof SPEEDS)[]).map((s) => (
                  <label key={s}>
                    <input
                      type="radio"
                      name="speed"
                      checked={speed === s}
                      onChange={() => {
                        setSpeed(s);
                        setPending({ ...pending, every: SPEEDS[s][0], within: SPEEDS[s][1] });
                      }}
                    />{" "}
                    {t(`speed.${s}`)}
                  </label>
                ))}
              </fieldset>
            )}
            <div className={styles.actions}>
              <button onClick={() => setPending(null)}>{t("cancel")}</button>
              <button className={styles.primary} onClick={addLink} disabled={!pending.medium}>
                {t("add")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

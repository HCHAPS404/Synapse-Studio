"use client";

// Virtual lab (F3 renderer, first slice of G6): runs a scene in the engine (WASM) and
// draws its entities with Three.js. The engine owns time; the page only asks it to
// catch up with the wall clock on every animation frame.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Mesh } from "three";
import { EngineCallError, Twin, type EntityView, type StateResult } from "@/engine/client";
import { useDetails } from "@/lib/details";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@/components/Icon";
import { AppHeader } from "@/components/shell/AppHeader";
import { Alert, Badge, IconButton, PanelHeader } from "@/components/ui";
import { useCommands, type Command } from "@/lib/commands";
import { useWebGL } from "@/lib/webgl";
import { useTokenColor } from "@/lib/tokens";
import styles from "./lab.module.css";

type SignalState = "on" | "off" | "fault" | "forced" | "unknown";
// Never colour alone: every state has its own icon and its name in text.
const ICONS: Record<SignalState, IconName> = { on: "success", off: "circle", fault: "warning", forced: "lock", unknown: "info" };

function signalState(v: boolean | number | null, isForced: boolean): SignalState {
  if (isForced) return "forced";
  if (v === null) return "unknown";
  if (typeof v === "boolean") return v ? "on" : "off";
  return v !== 0 ? "on" : "off";
}

/** 00:01.250 */
function clockText(ns: number): string {
  const ms = Math.floor(ns / 1e6);
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
}

const MAX_CATCH_UP_NS = 100_000_000; // never simulate more than 100 ms per frame

/** Simulated time driven by the wall clock; changed only through its methods. */
class SimClock {
  playing = true;
  speed = 1;
  simNs = 0;

  /** Advances by one frame and returns the new simulated time. */
  advance(deltaSeconds: number): number {
    if (this.playing) {
      this.simNs += Math.min(deltaSeconds * 1e9 * this.speed, MAX_CATCH_UP_NS);
    }
    return this.simNs;
  }

  toggle(): boolean {
    this.playing = !this.playing;
    return this.playing;
  }

  jumpTo(ns: number): void {
    this.simNs = ns;
  }
}

function Controls() {
  const { camera, gl } = useThree();
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.target.set(0, 0.02, 0);
    c.update();
    return () => c.dispose();
  }, [camera, gl]);
  return null;
}

function Entity({ view, twin }: { view: EntityView; twin: React.RefObject<Twin | null> }) {
  const mesh = useRef<Mesh>(null);
  const id = view.id;
  useFrame(() => {
    const t = twin.current;
    const m = mesh.current;
    if (!t || !m) return;
    const v = t.entities().find((e) => e.id === id);
    if (!v) return;
    m.position.set(...v.position);
    m.quaternion.set(...v.rotation);
    m.scale.set(...v.scale);
    if (v.color) {
      const mat = m.material as unknown as { color: { set: (c: string) => void } };
      mat.color.set(v.color);
    }
  });
  if (!view.shape) return null;
  const s = view.shape;
  return (
    <mesh ref={mesh} position={view.position}>
      {s.type === "box" && <boxGeometry args={s.size} />}
      {s.type === "sphere" && <sphereGeometry args={[s.radius, 32, 16]} />}
      {s.type === "cylinder" && <cylinderGeometry args={[s.radius, s.radius, s.height, 32]} />}
      <meshStandardMaterial color={view.color ?? "#888888"} />
    </mesh>
  );
}

function Stepper({ twin, clock, onState }: {
  twin: React.RefObject<Twin | null>;
  clock: SimClock;
  onState: (s: StateResult) => void;
}) {
  const last = useRef(0);
  useFrame((_, delta) => {
    const t = twin.current;
    if (!t) return;
    t.runUntil(clock.advance(delta));
    // Refresh the side panel about 10 times per second.
    const now = performance.now();
    if (now - last.current > 100) {
      last.current = now;
      onState(t.state());
    }
  });
  return null;
}

export interface SceneChoice {
  /** Message key under `lab.scenes`. */
  id: string;
  file: string;
  camera: [number, number, number];
}

/** Scene picker in the lab toolbar; remounts the lab when the scene changes. */
export function LabWithScenes({ scenes }: { scenes: SceneChoice[] }) {
  const tl = useTranslations("lab");
  const [index, setIndex] = useState(0);
  const choice = scenes[index] ?? scenes[0];
  if (!choice) return null;
  const picker = (
    <label className={styles.scenePicker}>
      <Icon name="layers" size={14} />
      <span className="sr-only">{tl("scene")}</span>
      <select value={index} onChange={(e) => setIndex(Number(e.target.value))}>
        {scenes.map((s, i) => (
          <option key={s.file} value={i}>
            {tl(`scenes.${s.id}`)}
          </option>
        ))}
      </select>
    </label>
  );
  return <VirtualLab key={choice.file} scene={choice.file} camera={choice.camera} sceneName={tl(`scenes.${choice.id}`)} picker={picker} />;
}

export function VirtualLab({
  scene,
  camera = [0.15, 0.12, 0.18],
  sceneName,
  picker,
}: {
  scene: string;
  camera?: [number, number, number];
  sceneName?: string;
  picker?: ReactNode;
}) {
  const twin = useRef<Twin | null>(null);
  const [clock] = useState(() => new SimClock());
  const details = useDetails();
  const t = useTranslations("lab");
  const webgl = useWebGL();
  const bg = useTokenColor("color-bg-app", "#101419");
  const gridMajor = useTokenColor("color-border-default", "#596879");
  const gridMinor = useTokenColor("color-bg-raised", "#222a33");
  const [forced, setForced] = useState<Set<string>>(new Set());
  const [entities, setEntities] = useState<EntityView[]>([]);
  const [state, setState] = useState<StateResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const json = await (await fetch(scene)).text();
        const t = await Twin.open(json);
        if (cancelled) {
          t.free();
          return;
        }
        twin.current = t;
        setText(json);
        setEntities(t.entities());
        setState(t.state());
      } catch (e) {
        setError(e instanceof EngineCallError ? `${e.error.code}: ${e.message}` : String(e));
      }
    })();
    return () => {
      cancelled = true;
      twin.current?.free();
      twin.current = null;
    };
  }, [scene]);

  const toggle = () => setPlaying(clock.toggle());

  const rewindOneSecond = () => {
    const t = twin.current;
    if (!t || !state) return;
    const dt = state.step > 0 ? state.t_ns / state.step : 1_000_000;
    const target = Math.max(0, state.step - Math.round(1e9 / dt));
    try {
      t.rewind(target);
      clock.jumpTo(target * dt);
      setState(t.state());
    } catch (e) {
      setError(e instanceof EngineCallError ? `${e.error.code}: ${e.message}` : String(e));
    }
  };

  const restart = async () => {
    if (!text) return;
    twin.current?.free();
    twin.current = await Twin.open(text);
    clock.jumpTo(0);
    setState(twin.current.state());
  };

  const force = (name: string) =>
    setForced((f) => {
      const next = new Set(f);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const flip = (name: string, value: boolean) => {
    twin.current?.inject(clock.simNs, name, !value);
  };

  const tp = useTranslations("shell.palette");
  const commands = useMemo<Command[]>(() => {
    const g = tp("groups.lab");
    return [
      { id: "lab.play", group: g, title: playing ? t("pause") : t("play"), icon: playing ? "pause" : "play", run: () => setPlaying(clock.toggle()) },
      { id: "lab.rewind", group: g, title: t("rewind"), icon: "rewind", run: () => document.getElementById("lab-rewind")?.click() },
      { id: "lab.restart", group: g, title: t("restart"), icon: "restart", run: () => document.getElementById("lab-restart")?.click() },
    ];
  }, [tp, t, playing, clock]);
  useCommands("lab", commands);

  const signals = state ? Object.entries(state.signals).filter(([name]) => details || !name.endsWith("_um")) : [];

  return (
    <div className={styles.frame}>
    <AppHeader current="lab" crumbs={[{ label: t("title") }, ...(sceneName ? [{ label: sceneName }] : [])]} />
    <main className={styles.body}>
      <section aria-label={t("view")} className={styles.viewport}>
        <div className={styles.toolbar} role="toolbar" aria-label={t("controls")}>
          {picker}
          {picker && <span className={styles.sep} aria-hidden="true" />}
          <IconButton
            icon={playing ? "pause" : "play"}
            label={playing ? t("pause") : t("play")}
            variant={playing ? "ghost" : "primary"}
            onClick={toggle}
            disabled={webgl === false}
          />
          <IconButton id="lab-rewind" icon="rewind" label={t("rewind")} onClick={rewindOneSecond} />
          <IconButton id="lab-restart" icon="restart" label={t("restart")} onClick={() => void restart()} />
          <span className={styles.sep} aria-hidden="true" />
          <span className={`mono num ${styles.clock}`} aria-label={t("time")}>
            {clockText(state?.t_ns ?? 0)}
          </span>
          <Badge tone={playing ? "success" : "neutral"} icon={playing ? "play" : "pause"}>
            {playing ? t("running") : t("paused")}
          </Badge>
        </div>
        <p className={styles.viewHint}>{t("orbitHint")}</p>
        {webgl === false && (
          <div className={styles.noWebgl} role="alert">
            <h2 className="type-ui-16">{t("noWebgl.title")}</h2>
            <p>{t("noWebgl.body")}</p>
          </div>
        )}
        {webgl && (
        <Canvas
          aria-label={t("canvas")}
          camera={{ position: camera, fov: 45, near: 0.001, far: 20 }}
        >
          {/* Three.js cannot read CSS variables: pass the resolved token colours. */}
          <color attach="background" args={[bg]} key={bg} />
          <ambientLight intensity={0.5} />
          <directionalLight position={[1, 2, 1]} intensity={1.5} />
          <gridHelper args={[2, 40, gridMajor, gridMinor]} key={`${gridMajor}${gridMinor}`} />
          {entities.map((e) => (
            <Entity key={e.id} view={e} twin={twin} />
          ))}
          <Stepper twin={twin} clock={clock} onState={setState} />
          <Controls />
        </Canvas>
        )}
      </section>
      <aside className={styles.side} aria-label={t("inspector")}>
        <PanelHeader title={t("simulation")} />
        <div className={styles.sideBody}>
          {error && <Alert tone="error">{error}</Alert>}
          <div className={styles.readout}>
            <span>{t("time")}</span>
            <strong className="mono num">{clockText(state?.t_ns ?? 0)}</strong>
          </div>
          {details && state && (
            <dl className={styles.facts}>
              <dt>{t("step")}</dt>
              <dd className="mono num">{state.step}</dd>
              <dt>{t("hash")}</dt>
              <dd className="mono">{state.hash}</dd>
            </dl>
          )}
          <p className={styles.note}>
            <Icon name="shield" size={14} />
            {t("note")}
          </p>
        </div>
        <PanelHeader title={t("signals")} actions={signals.length > 0 ? <Badge>{signals.length}</Badge> : undefined} />
        <ul className={styles.signals}>
          {signals.map(([name, v]) => {
            const s = signalState(v, forced.has(name));
            return (
              <li key={name} className={styles.signalCard} data-state={s}>
                <Icon name={ICONS[s]} size={16} className={styles.signalIcon} />
                <span className={styles.signalText}>
                  <span className="mono">{name}</span>
                  <span className={styles.muted}>{t(`state.${s}`)}</span>
                </span>
                <span className={`mono num ${styles.signalValue}`}>{v === null ? "?" : typeof v === "boolean" ? (v ? "1" : "0") : String(v)}</span>
                {typeof v === "boolean" && (
                  <span className={styles.signalActions}>
                    <button type="button" disabled={forced.has(name)} onClick={() => flip(name, v)} aria-label={t("toggleName", { name })}>
                      {t("toggle")}
                    </button>
                    <button type="button" aria-pressed={forced.has(name)} onClick={() => force(name)} aria-label={t("forceName", { name })}>
                      <Icon name="lock" size={12} />
                      {forced.has(name) ? t("release") : t("force")}
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        {signals.length > 0 && <p className={styles.footNote}>{t("forceNote")}</p>}
      </aside>
    </main>
    </div>
  );
}

"use client";

// Virtual lab (F3 renderer, first slice of G6): runs a scene in the engine (WASM) and
// draws its entities with Three.js. The engine owns time; the page only asks it to
// catch up with the wall clock on every animation frame.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Mesh } from "three";
import { EngineCallError, Twin, type EntityView, type StateResult } from "@/engine/client";
import { DetailsToggle } from "@/components/DetailsToggle";
import { useDetails } from "@/lib/details";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useWebGL } from "@/lib/webgl";
import { useTokenColor } from "@/lib/tokens";
import styles from "./lab.module.css";

type SignalState = "on" | "off" | "fault" | "forced" | "unknown";
const ICONS: Record<SignalState, string> = { on: "✓", off: "○", fault: "△", forced: "🔒", unknown: "?" };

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
  file: string;
  label: string;
  camera: [number, number, number];
}

/** Scene picker around the lab; remounts the lab when the scene changes. */
export function LabWithScenes({ scenes }: { scenes: SceneChoice[] }) {
  const tl = useTranslations("lab");
  const [index, setIndex] = useState(0);
  const choice = scenes[index] ?? scenes[0];
  if (!choice) return null;
  return (
    <div style={{ position: "relative" }}>
      <label className={styles.scenePicker}>
        <span>{tl("scene")}</span>
        <select value={index} onChange={(e) => setIndex(Number(e.target.value))}>
          {scenes.map((s, i) => (
            <option key={s.file} value={i}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <VirtualLab key={choice.file} scene={choice.file} camera={choice.camera} />
    </div>
  );
}

export function VirtualLab({
  scene,
  camera = [0.15, 0.12, 0.18],
}: {
  scene: string;
  camera?: [number, number, number];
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

  return (
    <main style={{ display: "grid", gridTemplateColumns: "1fr 320px", height: "100vh" }}>
      <section aria-label={t("view")} style={{ position: "relative" }}>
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
      <aside className={styles.side}>
        <nav className={styles.crumbs} aria-label={t("crumbs")}>
          <Link href="/">SYNAPSE Studio</Link>
          <span aria-hidden="true">/</span>
          <Link href="/ide">IDE</Link>
        </nav>
        <h1 className="type-ui-20" style={{ margin: 0 }}>{t("title")}</h1>
        <p className={styles.muted}>{t("note")}</p>
        {error && (
          <p role="alert" className={styles.error}>
            <Icon name="error" size={16} /> {error}
          </p>
        )}
        <div className={styles.controls}>
          <button className="btn-primary" onClick={toggle} disabled={webgl === false}>
            <Icon name={playing ? "pause" : "play"} size={16} /> {playing ? t("pause") : t("play")}
          </button>
          <button onClick={rewindOneSecond}>
            <Icon name="rewind" size={16} /> {t("rewind")}
          </button>
          <button onClick={restart}>
            <Icon name="restart" size={16} /> {t("restart")}
          </button>
        </div>
        {state && (
          <>
            <p className={`mono ${styles.time}`} aria-label={t("time")}>
              {clockText(state.t_ns)}
            </p>
            {details && (
              <p className={`mono ${styles.muted}`}>
                {t("step")} {state.step} · {t("hash")} {state.hash}
              </p>
            )}
            <h2 className="type-ui-16" style={{ margin: "16px 0 8px" }}>{t("signals")}</h2>
            <ul className={styles.signals}>
              {Object.entries(state.signals)
                .filter(([name]) => details || !name.endsWith("_um"))
                .map(([name, v]) => {
                  const s = signalState(v, forced.has(name));
                  return (
                    <li key={name} className={styles.signalCard} data-state={s}>
                      <span className={styles.signalIcon} aria-hidden="true">{ICONS[s]}</span>
                      <span>
                        <strong>{t(`state.${s}`)}</strong>
                        <span className={`mono ${styles.muted}`}>{name}</span>
                      </span>
                      <span className="mono">{v === null ? "?" : typeof v === "boolean" ? (v ? "1" : "0") : String(v)}</span>
                      {typeof v === "boolean" && (
                        <span className={styles.signalActions}>
                          <button disabled={forced.has(name)} onClick={() => flip(name, v)} aria-label={t("toggleName", { name })}>
                            {t("toggle")}
                          </button>
                          <button aria-pressed={forced.has(name)} onClick={() => force(name)} aria-label={t("forceName", { name })}>
                            {forced.has(name) ? t("release") : t("force")}
                          </button>
                        </span>
                      )}
                    </li>
                  );
                })}
            </ul>
            <p className={styles.muted}>{t("forceNote")}</p>
            <p>
              <DetailsToggle />
            </p>
          </>
        )}
      </aside>
    </main>
  );
}

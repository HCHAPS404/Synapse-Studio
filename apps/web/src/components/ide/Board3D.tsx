"use client";

// Interactive 3D board (W-R4): a generic procedural model built from the board data
// (no vendor CAD). Hover a header pin to see its name, click it to select it. The
// on-board LED follows the engine signal of its chip pin.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { MeshStandardMaterial } from "three";
import { useTranslations } from "next-intl";
import { ledChipPin, outputAt, type Playback } from "@/lib/program";
import { functionKey, type Board, type BoardPin } from "@/lib/targets";
import { loadBoardModel, type BoardModel } from "@/lib/models";
import { useDetails } from "@/lib/details";
import { useWebGL } from "@/lib/webgl";
import { ModelBoard } from "./ModelBoard";
import { tokenColor } from "@/lib/tokens";

interface HoverInfo {
  label: string;
  chipPin: string;
  functions: string[];
}
import styles from "./ide.module.css";

const MM = 0.001;
const PITCH = 2.54 * MM;
const LED_ON = "#e69f00"; // Okabe–Ito orange: visible for every type of colour vision
const LED_OFF = "#3a2a10";

interface Placed {
  pin: BoardPin;
  x: number;
  z: number;
}

/** Two header rows: digital labels on the far edge, analog and the rest on the near one. */
function layout(pins: BoardPin[], hasLabels: boolean) {
  let far: BoardPin[];
  let near: BoardPin[];
  if (hasLabels) {
    far = pins.filter((p) => /^D\d+$/.test(p.label));
    near = pins.filter((p) => !/^D\d+$/.test(p.label));
  } else {
    const half = Math.ceil(pins.length / 2);
    far = pins.slice(0, half);
    near = pins.slice(half);
  }
  const cols = Math.max(far.length, near.length, 8);
  const width = cols * PITCH + 16 * MM;
  const depth = hasLabels ? 53 * MM : 26 * MM;
  const row = (list: BoardPin[], z: number): Placed[] =>
    list.map((pin, i) => ({ pin, x: (i - (list.length - 1) / 2) * PITCH, z }));
  return {
    width,
    depth,
    placed: [...row(far, -depth / 2 + 3 * MM), ...row(near, depth / 2 - 3 * MM)],
  };
}

function Controls() {
  const { camera, gl } = useThree();
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.update();
    return () => c.dispose();
  }, [camera, gl]);
  return null;
}

/** Plays a recorded program run in time and drives the LED material. */
function LedDriver({
  playback,
  led,
  onTime,
  onDone,
}: {
  playback: Playback;
  led: React.RefObject<MeshStandardMaterial | null>;
  onTime: (ns: number) => void;
  onDone: () => void;
}) {
  const clockRef = useRef({ ns: 0, last: 0, done: false });
  useFrame((_, delta) => {
    const clock = clockRef.current;
    const m = led.current;
    if (clock.done) return;
    clock.ns = Math.min(clock.ns + Math.min(delta * 1e9, 100_000_000), playback.endNs);
    if (m && playback.ledIo) {
      const on = outputAt(playback.events, playback.ledIo, clock.ns);
      m.color.set(on ? LED_ON : LED_OFF);
      m.emissive.set(on ? LED_ON : "#000000");
    }
    const now = performance.now();
    if (now - clock.last > 100 || clock.ns >= playback.endNs) {
      clock.last = now;
      onTime(clock.ns);
    }
    if (clock.ns >= playback.endNs) {
      clock.done = true;
      onDone();
    }
  });
  return null;
}
export function Board3D({
  board,
  pins,
  selected,
  onSelect,
  playback,
  onTime,
  onDone,
}: {
  board: Board;
  pins: BoardPin[];
  selected: string | null;
  onSelect: (label: string) => void;
  /** The current program run, or `null` when nothing runs. */
  playback: Playback | null;
  onTime: (ns: number) => void;
  onDone: () => void;
}) {
  const t = useTranslations("ide.board3d");
  const tp = useTranslations("ide.pins");
  const tl = useTranslations("lab");
  const webgl = useWebGL();
  const details = useDetails();
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const led = useRef<MeshStandardMaterial | null>(null);
  const { width, depth, placed } = useMemo(() => layout(pins, board.pins !== null), [pins, board.pins]);
  const ledPin = ledChipPin(board);
  // Martin's Blender model when there is one; `undefined` while it loads.
  const [model, setModel] = useState<BoardModel | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void loadBoardModel(board.name).then((m) => alive && setModel(m));
    return () => {
      alive = false;
    };
  }, [board.name]);

  // Back to "off" when a run ends or is stopped.
  useEffect(() => {
    if (playback) return;
    led.current?.color.set(LED_OFF);
    led.current?.emissive.set("#000000");
  }, [playback]);

  const ledPlace = placed.find((p) => p.pin.chipPin === ledPin);
  const span = model ? Math.max(model.pinout.size_mm[0], model.pinout.size_mm[1]) / 1000 : width;
  const uses = (fns: string[]) =>
    details ? fns.join(", ") : [...new Set(fns.map((f) => tp(`fn.${functionKey(f)}`)))].join(", ");

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      {webgl === false && (
        <div role="alert" style={{ display: "grid", placeContent: "center", height: "100%", padding: 24, textAlign: "center", maxWidth: 440, margin: "0 auto" }}>
          <strong>{tl("noWebgl.title")}</strong>
          <p className={styles.muted}>{tl("noWebgl.body")}</p>
        </div>
      )}
      {model !== undefined && webgl && (
        <Canvas
          aria-label={t("canvas")}
          camera={{ position: [0, span * 1.0, span * 0.85], fov: 40, near: 0.001, far: 5 }}
        >
          <color attach="background" args={["#0b0d10"]} />
          <hemisphereLight args={["#ffffff", "#30343a", 1.2]} />
          <directionalLight position={[0.2, 0.5, 0.3]} intensity={2} />
          <directionalLight position={[-0.3, 0.4, -0.2]} intensity={0.6} />
          {model ? (
            <Suspense fallback={null}>
              <ModelBoard
                model={model}
                selected={selected}
                onSelect={onSelect}
                onHover={(p) =>
                  setHover(p ? { label: p.label, chipPin: p.chipPin ?? "", functions: p.functions } : null)
                }
                playback={playback}
                onTime={onTime}
                onDone={onDone}
              />
            </Suspense>
          ) : (
            <>
              {/* Simple board, for boards without a model */}
              <mesh position={[0, -0.8 * MM, 0]}>
                <boxGeometry args={[width, 1.6 * MM, depth]} />
                <meshStandardMaterial color="#14532d" />
              </mesh>
              <mesh position={[0, 0.9 * MM, 0]}>
                <boxGeometry args={[Math.min(width * 0.3, 35 * MM), 1.8 * MM, Math.min(depth * 0.3, 10 * MM)]} />
                <meshStandardMaterial color="#1b1b1f" />
              </mesh>
              {placed.map(({ pin, x, z }) => {
                const isSel = selected === pin.label;
                const isHover = hover?.label === pin.label;
                return (
                  <mesh
                    key={pin.label}
                    position={[x, 4.25 * MM, z]}
                    onPointerOver={(e) => {
                      e.stopPropagation();
                      setHover(pin);
                    }}
                    onPointerOut={() => setHover((h) => (h?.label === pin.label ? null : h))}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(pin.label);
                    }}
                  >
                    <boxGeometry args={[2.3 * MM, 8.5 * MM, 2.3 * MM]} />
                    <meshStandardMaterial
                      color={
                        isSel
                          ? tokenColor("color-focus-ring", "#b8a4ff")
                          : isHover
                            ? tokenColor("color-accent-default", "#75d9d0")
                            : "#202024"
                      }
                    />
                  </mesh>
                );
              })}
              {ledPin && (
                <mesh position={[ledPlace ? ledPlace.x : width / 2 - 6 * MM, 0.8 * MM, ledPlace ? ledPlace.z + 7 * MM : 0]}>
                  <boxGeometry args={[3 * MM, 1.2 * MM, 1.6 * MM]} />
                  <meshStandardMaterial ref={led} color={LED_OFF} />
                </mesh>
              )}
              {playback && <LedDriver playback={playback} led={led} onTime={onTime} onDone={onDone} />}
            </>
          )}
          <Controls />
        </Canvas>
      )}
      <div className={styles.overlay}>
        {!ledPin && !model && <span className={styles.hover}>{t("noLed")}</span>}
        {playback && Object.keys(playback.pinOf).length === 0 && <span className={styles.hover}>{t("ledNotUsed")}</span>}
        {hover && (
          <span className={styles.hover} role="status">
            <strong>{hover.label}</strong>
            {details && hover.chipPin && ` · ${hover.chipPin}`}
            {hover.functions.length > 0 && ` · ${uses(hover.functions)}`}
          </span>
        )}
      </div>
    </div>
  );
}
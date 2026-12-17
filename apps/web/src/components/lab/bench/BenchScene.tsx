"use client";

// The bench canvas (lab-bench B-R2..B-R6): the table, every device and part, cables to
// their pins, dragging on the bench plane and dropping from the library.
import { Canvas, useThree } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, MOUSE, PerspectiveCamera, Plane, Raycaster, TOUCH, Vector2, Vector3, type Camera, type Object3D } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { FOOTPRINT, TABLE, type BenchItem } from "@/lib/bench";
import type { BoardModel, DeviceModel } from "@/lib/models";
import type { Part } from "@/lib/parts";
import { propHalf, type Prop } from "@/lib/props";
import type { ProjectDevice } from "@/lib/projects";
import { useTokenColor } from "@/lib/tokens";
import { Footprint, GenericDevice, GlbBoard, GlbDevice, PART_HALF, PartModel, PropModel, switchNode, type DeviceShape } from "./models";

export interface SceneDevice {
  id: string;
  device: ProjectDevice;
  /** Board model; `null` when the board has none (generic model), `undefined` while it loads. */
  model: BoardModel | null | undefined;
  /** Pin labels a cable may plug into (for the generic models' anchors). */
  pins: string[];
  at: BenchItem;
  /** A model of the device itself (robot arm, PLC bench), drawn instead of a board. */
  kit?: { model: DeviceModel; nodes: Record<string, string>; on: Record<string, boolean>; pose?: readonly number[] } | null;
}

export interface ScenePart {
  id: string;
  part: Part;
  value: string | null;
  at: BenchItem;
}

export interface SceneProp {
  id: string;
  prop: Prop;
  at: BenchItem;
}

export interface Cable {
  key: string;
  part: string;
  device: string;
  /** Board pin label on the device, when known. */
  pin: string | null;
  on: boolean;
}

const rad = (deg: number) => (-deg * Math.PI) / 180;

function rotate(v: Vector3, deg: number): Vector3 {
  return v.clone().applyAxisAngle(new Vector3(0, 1, 0), rad(deg));
}

/** Bench area to frame: min x, min z, max x, max z. */
type Box = [number, number, number, number];

/** What the camera frames when the bench is empty: the middle of the table. */
// An empty bench shows the whole table, so its edges and size read at once.
const EMPTY_VIEW: Box = [-TABLE.w / 2, -TABLE.d / 2, TABLE.w / 2, TABLE.d / 2];

/**
 * Orbit controls that pause while an item is dragged. Each new `fitKey` frames `box`
 * from the front, about 50° above the bench (lab-bench B-R2).
 */
function Controls({
  enabled,
  fitKey,
  box,
  arrows,
  onControls,
}: {
  enabled: boolean;
  fitKey: number;
  box: Box;
  /** Arrow keys pan the view (they move the selected item otherwise). */
  arrows: boolean;
  onControls: (c: OrbitControls | null) => void;
}) {
  const { camera, gl } = useThree();
  const ref = useRef<OrbitControls | null>(null);
  const latest = useRef(box);
  const arrowsRef = useRef(arrows);
  useEffect(() => {
    latest.current = box;
    arrowsRef.current = arrows;
  });
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.maxPolarAngle = Math.PI * 0.47;
    c.minDistance = 0.12;
    c.maxDistance = 3;
    c.enableDamping = false;
    // Navigation (lab-bench B-R10): drag on the bench to move across it, right-drag or
    // Shift + drag to turn around the point, wheel to zoom towards the pointer.
    c.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE };
    c.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE };
    c.screenSpacePanning = false;
    c.zoomToCursor = true;
    c.panSpeed = 1.2;
    // The point the view turns around stays over the table.
    const hold = () => {
      const x = Math.min(TABLE.w / 2, Math.max(-TABLE.w / 2, c.target.x));
      const z = Math.min(TABLE.d / 2, Math.max(-TABLE.d / 2, c.target.z));
      if (x !== c.target.x || z !== c.target.z) {
        camera.position.x += x - c.target.x;
        camera.position.z += z - c.target.z;
        c.target.x = x;
        c.target.z = z;
      }
    };
    c.addEventListener("change", hold);
    // W A S D (and the arrows when nothing is selected) pan along the ground.
    const onKey = (e: KeyboardEvent) => {
      const el = e.target;
      if ((el instanceof Element && el.closest("input, select, textarea, [contenteditable]")) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const wasd = ["w", "a", "s", "d"].includes(k);
      const arrow = arrowsRef.current && ["arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k);
      if (!wasd && !arrow) return;
      e.preventDefault();
      const step = camera.position.distanceTo(c.target) * (e.shiftKey ? 0.25 : 0.08);
      const ahead = c.target.clone().sub(camera.position).setY(0).normalize();
      const right = new Vector3().crossVectors(ahead, new Vector3(0, 1, 0)).normalize();
      const move = new Vector3();
      if (k === "w" || k === "arrowup") move.add(ahead);
      if (k === "s" || k === "arrowdown") move.sub(ahead);
      if (k === "d" || k === "arrowright") move.add(right);
      if (k === "a" || k === "arrowleft") move.sub(right);
      move.multiplyScalar(step);
      c.target.add(move);
      camera.position.add(move);
      c.update();
    };
    window.addEventListener("keydown", onKey);
    ref.current = c;
    onControls(c);
    return () => {
      window.removeEventListener("keydown", onKey);
      c.removeEventListener("change", hold);
      onControls(null);
      c.dispose();
    };
  }, [camera, gl, onControls]);
  useEffect(() => {
    const c = ref.current;
    if (!c || !(camera instanceof PerspectiveCamera)) return;
    const [x0, z0, x1, z1] = latest.current;
    const r = Math.max(0.07, Math.hypot(x1 - x0, z1 - z0) / 2);
    const aspect = gl.domElement.clientWidth / Math.max(1, gl.domElement.clientHeight);
    const v = (camera.fov * Math.PI) / 180;
    const h = 2 * Math.atan(Math.tan(v / 2) * aspect);
    const dist = Math.min(c.maxDistance, Math.max(c.minDistance, (r * 1.2) / Math.sin(Math.min(v, h) / 2)));
    const center = new Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2);
    c.target.copy(center);
    camera.position.copy(center).addScaledVector(new Vector3(0, 0.77, 0.64).normalize(), dist);
    c.update();
  }, [fitKey, camera, gl]);
  useEffect(() => {
    if (ref.current) ref.current.enabled = enabled;
  }, [enabled]);
  return null;
}

/** A 5 cm grid on the bench mat, square cells over the whole table. */
function Grid({ color }: { color: string }) {
  const geometry = useMemo(() => {
    const pts: number[] = [];
    const [hx, hz] = [TABLE.w / 2, TABLE.d / 2];
    for (let i = 0; i <= Math.round(TABLE.w / 0.05); i++) pts.push(-hx + i * 0.05, 0, -hz, -hx + i * 0.05, 0, hz);
    for (let i = 0; i <= Math.round(TABLE.d / 0.05); i++) pts.push(-hx, 0, -hz + i * 0.05, hx, 0, -hz + i * 0.05);
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  return (
    <lineSegments geometry={geometry} position={[0, 0.0006, 0]} raycast={() => null}>
      <lineBasicMaterial color={color} />
    </lineSegments>
  );
}

/** Gives the page a way to turn a screen point into a point on the bench. */
function Picker({ onPicker }: { onPicker: (pick: (x: number, y: number) => Vector3 | null) => void }) {
  const { camera, gl } = useThree();
  useEffect(() => {
    const ray = new Raycaster();
    const plane = new Plane(new Vector3(0, 1, 0), 0);
    onPicker((x, y) => {
      const r = gl.domElement.getBoundingClientRect();
      ray.setFromCamera(new Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera as Camera);
      const hit = new Vector3();
      return ray.ray.intersectPlane(plane, hit) ? hit : null;
    });
  }, [camera, gl, onPicker]);
  return null;
}

/** Jumper colours: physical red when idle, the signal-on and focus tokens otherwise. */
function CableMesh({ from, to, on, selected, colors }: { from: Vector3; to: Vector3; on: boolean; selected: boolean; colors: { on: string; selected: string } }) {
  const curve = useMemo(() => {
    const mid = from.clone().add(to).multiplyScalar(0.5);
    mid.y = Math.max(from.y, to.y) + 0.03 + from.distanceTo(to) * 0.25;
    const a = from.clone().lerp(mid, 0.5);
    const b = to.clone().lerp(mid, 0.5);
    a.y = mid.y * 0.85;
    b.y = mid.y * 0.85;
    return new CatmullRomCurve3([from, a, mid, b, to]);
  }, [from, to]);
  return (
    <mesh raycast={() => null}>
      <tubeGeometry args={[curve, 48, selected ? 0.0016 : 0.0011, 8, false]} />
      <meshStandardMaterial color={on ? colors.on : selected ? colors.selected : "#c84b31"} emissive={on ? colors.on : "#000000"} emissiveIntensity={on ? 0.8 : 0} roughness={0.6} />
    </mesh>
  );
}

export function BenchScene({
  devices,
  parts,
  props,
  cables,
  selected,
  onSelect,
  onHover,
  onMove,
  onMoveEnd,
  onUse,
  onUseDevice,
  onDrop,
  live,
  label,
  overlay,
  fitKey,
}: {
  /** Changes when the camera should frame everything on the bench again. */
  fitKey: number;
  devices: SceneDevice[];
  parts: ScenePart[];
  props: SceneProp[];
  cables: Cable[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  onMove: (id: string, x: number, z: number) => void;
  onMoveEnd: (id: string) => void;
  /** A click on a part during a run (press a button, flip a switch). */
  onUse: (id: string) => void;
  /** A click on a switch of a device's own panel during a run (`sw_I<n>` node). */
  onUseDevice: (device: string, node: string) => void;
  /** A library item dropped at a bench point. */
  onDrop: (key: string, x: number, z: number) => void;
  live: boolean;
  label: string;
  overlay?: ReactNode;
}) {
  const bg = useTokenColor("color-bg-canvas", "#0a0e13");
  const accent = useTokenColor("color-accent-default", "#45d0c1");
  const focus = useTokenColor("color-focus-ring", "#b8a4ff");
  const signalOn = useTokenColor("color-signal-on", "#009e73");
  const propColor = useTokenColor("color-text-tertiary", "#8794a1");
  // The work surface must read against the canvas in both themes: a table, a lighter mat
  // and a 5 cm grid as a guide (DS-R12: one flat tone, no pattern or glow).
  const tableColor = useTokenColor("color-bg-overlay", "#212b35");
  const matColor = useTokenColor("color-bg-active", "#25303b");
  const gridColor = useTokenColor("color-border-default", "#617185");
  const pick = useRef<((x: number, y: number) => Vector3 | null) | null>(null);
  const drag = useRef<{ id: string; dx: number; dz: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [shapes, setShapes] = useState<Record<string, DeviceShape>>({});
  const onPicker = useCallback((p: (x: number, y: number) => Vector3 | null) => {
    pick.current = p;
  }, []);
  // The orbit controls, so a grab can stop them at once: they see the same pointerdown
  // before React renders `enabled={false}`.
  const orbit = useRef<OrbitControls | null>(null);
  const onControls = useCallback((c: OrbitControls | null) => {
    orbit.current = c;
  }, []);
  // Double-click on an item moves the view over it (the target and the camera together).
  const focusOn = (x: number, z: number) => {
    const c = orbit.current;
    if (!c) return;
    const dx = x - c.target.x;
    const dz = z - c.target.z;
    c.target.x += dx;
    c.target.z += dz;
    c.object.position.x += dx;
    c.object.position.z += dz;
    c.update();
  };
  // The model's shape is memoized, so the same value arriving again changes nothing.
  const setShape = useCallback((id: string, s: DeviceShape) => setShapes((all) => (all[id] === s ? all : { ...all, [id]: s })), []);

  const start = (id: string, at: BenchItem, point: Vector3, hit: Object3D | null = null) => {
    onSelect(id);
    if (live) {
      const sw = switchNode(hit);
      if (sw) onUseDevice(id, sw);
      else onUse(id);
      return;
    }
    drag.current = { id, dx: point.x - at.x, dz: point.z - at.z, moved: false };
    if (orbit.current) orbit.current.enabled = false;
    setDragging(true);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || !pick.current) return;
    const p = pick.current(e.clientX, e.clientY);
    if (!p) return;
    d.moved = true;
    onMove(d.id, p.x - d.dx, p.z - d.dz);
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (d?.moved) onMoveEnd(d.id);
  };
  const onDragOver = (e: DragEvent) => {
    if (e.dataTransfer.types.includes("application/x-synapse-library")) e.preventDefault();
  };
  const onDropEvent = (e: DragEvent) => {
    const key = e.dataTransfer.getData("application/x-synapse-library");
    const p = pick.current?.(e.clientX, e.clientY);
    if (key && p) {
      e.preventDefault();
      onDrop(key, p.x, p.z);
    }
  };

  // Cable ends: the part's back edge, and the device pin (or its middle).
  const partAt = new Map(parts.map((p) => [p.id, p.at]));
  const devAt = new Map(devices.map((d) => [d.id, d.at]));
  const ends = cables.flatMap((c) => {
    const pa = partAt.get(c.part);
    const da = devAt.get(c.device);
    if (!pa || !da) return [];
    const from = new Vector3(pa.x, 0, pa.z).add(rotate(new Vector3(0, 0.006, -PART_HALF + 0.004), pa.rot));
    const local = (c.pin && shapes[c.device]?.anchors.get(c.pin)) || new Vector3(0, 0.012, 0);
    const to = new Vector3(da.x, 0, da.z).add(rotate(local, da.rot));
    return [{ c, from, to }];
  });

  // Everything on the bench, for the camera (rotation-proof: the larger half on both axes).
  const spans = [
    ...devices.map((d) => {
      const s = shapes[d.id]?.size;
      return { at: d.at, h: s ? Math.max(s[0], s[1]) / 2 : FOOTPRINT.device };
    }),
    ...parts.map((p) => ({ at: p.at, h: FOOTPRINT.part })),
    ...props.map((p) => ({ at: p.at, h: Math.max(...propHalf(p.prop)) })),
  ];
  const box: Box =
    spans.length === 0
      ? EMPTY_VIEW
      : [
          Math.min(...spans.map((s) => s.at.x - s.h)),
          Math.min(...spans.map((s) => s.at.z - s.h)),
          Math.max(...spans.map((s) => s.at.x + s.h)),
          Math.max(...spans.map((s) => s.at.z + s.h)),
        ];

  return (
    <div
      style={{ position: "absolute", inset: 0, touchAction: "none" }}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerLeave={end}
      onDragOver={onDragOver}
      onDrop={onDropEvent}
    >
      <Canvas aria-label={label} shadows camera={{ position: [0, 0.75, 0.95], fov: 42, near: 0.01, far: 20 }} onPointerMissed={() => !dragging && onSelect(null)}>
        <color attach="background" args={[bg]} key={bg} />
        <hemisphereLight args={["#ffffff", "#3a3f45", 1.1]} />
        <directionalLight position={[0.6, 1.4, 0.8]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} />
        <directionalLight position={[-0.8, 0.9, -0.6]} intensity={0.4} />
        {/* The bench: a mat on a table, with a 5 cm grid. */}
        <mesh position={[0, -0.02, 0]} receiveShadow>
          <boxGeometry args={[TABLE.w + 0.08, 0.04, TABLE.d + 0.08]} />
          <meshStandardMaterial color={tableColor} roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.0002, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[TABLE.w, TABLE.d]} />
          <meshStandardMaterial color={matColor} roughness={0.95} />
        </mesh>
        <Grid color={gridColor} />

        {devices.map((d) => {
          const size = shapes[d.id]?.size ?? d.kit?.model.size ?? [0.07, 0.054];
          return (
            <group
              key={d.id}
              position={[d.at.x, 0, d.at.z]}
              rotation={[0, rad(d.at.rot), 0]}
              onPointerDown={(e) => {
                e.stopPropagation();
                start(d.id, d.at, e.point, e.object);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                onHover(d.id);
              }}
              onPointerOut={() => onHover(null)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                focusOn(d.at.x, d.at.z);
              }}
            >
              <Suspense fallback={<Footprint w={size[0]} d={size[1]} color={accent} opacity={0.12} />}>
                {d.kit ? (
                  <GlbDevice model={d.kit.model} nodes={d.kit.nodes} on={d.kit.on} pose={d.kit.pose} onReady={(s) => setShape(d.id, s)} />
                ) : d.kit === undefined || d.model === undefined ? (
                  <Footprint w={size[0]} d={size[1]} color={accent} opacity={0.12} />
                ) : d.model ? (
                  <GlbBoard model={d.model} onReady={(s) => setShape(d.id, s)} />
                ) : (
                  <GenericDevice kind={d.device.kind} pins={d.pins} onReady={(s) => setShape(d.id, s)} />
                )}
              </Suspense>
              {selected === d.id && <Footprint w={size[0] + 0.012} d={size[1] + 0.012} color={focus} opacity={0.35} />}
            </group>
          );
        })}

        {parts.map((p) => (
          <group
            key={p.id}
            position={[p.at.x, 0, p.at.z]}
            rotation={[0, rad(p.at.rot), 0]}
            onPointerDown={(e) => {
              e.stopPropagation();
              start(p.id, p.at, e.point);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              onHover(p.id);
            }}
            onPointerOut={() => onHover(null)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              focusOn(p.at.x, p.at.z);
            }}
          >
            <PartModel part={p.part} value={p.value} />
            <Footprint w={PART_HALF * 2 + 0.008} d={PART_HALF * 2 + 0.008} color={selected === p.id ? focus : accent} opacity={selected === p.id ? 0.4 : 0.06} />
          </group>
        ))}

        {props.map((p) => {
          const [hx, hz] = propHalf(p.prop);
          return (
            <group
              key={p.id}
              position={[p.at.x, 0, p.at.z]}
              rotation={[0, rad(p.at.rot), 0]}
              onPointerDown={(e) => {
                e.stopPropagation();
                start(p.id, p.at, e.point);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                onHover(p.id);
              }}
              onPointerOut={() => onHover(null)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                focusOn(p.at.x, p.at.z);
              }}
            >
              <PropModel prop={p.prop} color={propColor} />
              <Footprint w={hx * 2 + 0.012} d={hz * 2 + 0.012} color={selected === p.id ? focus : accent} opacity={selected === p.id ? 0.4 : 0.06} />
            </group>
          );
        })}

        {ends.map(({ c, from, to }) => (
          <CableMesh key={c.key} from={from} to={to} on={c.on} selected={selected === c.part || selected === c.device} colors={{ on: signalOn, selected: focus }} />
        ))}

        <Picker onPicker={onPicker} />
        <Controls enabled={!dragging} fitKey={fitKey} box={box} arrows={selected === null} onControls={onControls} />
      </Canvas>
      {overlay}
    </div>
  );
}

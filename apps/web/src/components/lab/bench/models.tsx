"use client";

// 3D models of the lab bench (lab-bench B-R3): Martin's board models when a board has
// one, generic models otherwise, and a generic model for every part. No vendor marks.
// Colours are physical material colours (Three.js cannot read CSS variables).
import { useFrame, useLoader } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Box3, Color, MeshStandardMaterial, Quaternion, Vector3, type Group, type Mesh, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { BoardModel, DeviceModel } from "@/lib/models";
import type { DeviceKind } from "@/lib/projects";
import type { Part, PartKind } from "@/lib/parts";
import type { Prop } from "@/lib/props";

const MM = 0.001;
const PCB = { mcu: "#1f5f3a", fpga: "#5a1f24", host: "#1d4f2e", module: "#1d3f6e" };
const LED = { red: "#ff3b30", green: "#30d158", yellow: "#ffd60a", blue: "#0a84ff" };

/** Local anchor of each board pin label (where a cable plugs in), in metres. */
export type Anchors = Map<string, Vector3>;

/** What a device model reports once loaded: its pin anchors and its footprint (x, z). */
export interface DeviceShape {
  anchors: Anchors;
  size: [number, number];
}

/** Half size of each part's base plate; parts are breakout modules on a 30 mm plate. */
export const PART_HALF = 0.015;

function Box({ size, at, color, metal = 0, rough = 0.7 }: { size: [number, number, number]; at: [number, number, number]; color: string; metal?: number; rough?: number }) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} metalness={metal} roughness={rough} />
    </mesh>
  );
}

function Cyl({ r, h, at, color, metal = 0, segments = 28 }: { r: number; h: number; at: [number, number, number]; color: string; metal?: number; segments?: number }) {
  return (
    <mesh position={at} castShadow>
      <cylinderGeometry args={[r, r, h, segments]} />
      <meshStandardMaterial color={color} metalness={metal} roughness={0.5} />
    </mesh>
  );
}

/** A board model from the pipeline, sitting on the bench, with the anchors of its pins. */
export function GlbBoard({ model, onReady }: { model: BoardModel; onReady: (s: DeviceShape) => void }) {
  const gltf = useLoader(GLTFLoader, model.glb);
  const { scene, lift, shape } = useMemo(() => {
    const s = gltf.scene.clone(true);
    s.updateMatrixWorld(true);
    const box = new Box3().setFromObject(s);
    // The board sits centred on its bench spot, on the bench top.
    const mid = box.getCenter(new Vector3());
    const offset = new Vector3(-mid.x, -box.min.y, -mid.z);
    const a: Anchors = new Map();
    for (const p of model.pinout.pins) {
      const node = s.getObjectByName(p.node);
      if (!node) continue;
      const b = new Box3().setFromObject(node);
      const c = b.getCenter(new Vector3());
      c.y = b.max.y;
      a.set(p.label, c.add(offset));
    }
    const size = box.getSize(new Vector3());
    return { scene: s, lift: offset, shape: { anchors: a, size: [size.x, size.z] as [number, number] } };
  }, [gltf, model]);
  useEffect(() => onReady(shape), [shape, onReady]);
  return <primitive object={scene} position={lift} />;
}

/** Lit colour of the bench's pilot lamps (physical lamp colour from Martin's bench.json). */
const PILOT_ON = "#28cd5a";
/** The panel toggles turn 44° about their local x from off (+22°) to on (−22°). */
const TOGGLE_ON = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (-44 * Math.PI) / 180);
const IDENTITY = new Quaternion();
const AXIS_Y = new Vector3(0, 1, 0);
/** The joint nodes of the SCARA arm model, in the order of its axes. */
const ARM_JOINTS = ["joint1", "joint2", "joint3", "joint4"];

/**
 * Its own copy of a device model (robot arm, PLC bench): centred on its bench spot, the
 * anchor of each port, lamps that can light and switches that can flip.
 */
class DeviceRig {
  readonly scene: Group;
  readonly offset: Vector3;
  readonly shape: DeviceShape;
  private readonly lamps = new Map<string, { mat: MeshStandardMaterial; lens: Color }[]>();
  private readonly toggles = new Map<string, { node: Object3D; rest: Quaternion }>();
  /** Joints of an arm (`joint1`..`joint4`), when the model has them, with their rest position. */
  private readonly joints: { node: Object3D; rest: Vector3 }[] = [];
  /** Push buttons (ON, OFF): their own materials, which glow while pressed. */
  private readonly pushes = new Map<string, { mat: MeshStandardMaterial; lens: Color }[]>();

  constructor(source: Group, model: DeviceModel, nodes: Record<string, string>) {
    this.scene = source.clone(true);
    this.scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(this.scene);
    const mid = box.getCenter(new Vector3());
    this.offset = new Vector3(-mid.x, -box.min.y, -mid.z);
    for (const name of model.outputs) {
      const node = this.scene.getObjectByName(name);
      const mats: { mat: MeshStandardMaterial; lens: Color }[] = [];
      // Each lamp gets its own material, so lighting one copy does not light the others.
      node?.traverse((o) => {
        const m = o as Mesh;
        if (m.isMesh && m.material instanceof MeshStandardMaterial) {
          const own = m.material.clone();
          m.material = own;
          mats.push({ mat: own, lens: own.color.clone() });
        }
      });
      this.lamps.set(name, mats);
    }
    if (model.kind === "robot") {
      for (const name of ARM_JOINTS) {
        const node = this.scene.getObjectByName(name);
        if (node) this.joints.push({ node, rest: node.position.clone() });
      }
    }
    for (const name of model.inputs) {
      const node = this.scene.getObjectByName(name);
      if (!node) continue;
      if (name.startsWith("btn_")) {
        const mats: { mat: MeshStandardMaterial; lens: Color }[] = [];
        node.traverse((o) => {
          const m = o as Mesh;
          if (m.isMesh && m.material instanceof MeshStandardMaterial) {
            const own = m.material.clone();
            m.material = own;
            mats.push({ mat: own, lens: own.color.clone() });
          }
        });
        this.pushes.set(name, mats);
      } else this.toggles.set(name, { node, rest: node.quaternion.clone() });
    }
    // Cable ends: the top of the port's switch or lamp; ports without one share the plug
    // node (the back of an arm's base, the terminal strip of a bench), 8 mm apart.
    const anchors: Anchors = new Map();
    const plug = this.scene.getObjectByName(model.plug);
    const pb = plug ? new Box3().setFromObject(plug) : box;
    const plugAt = model.kind === "robot" ? new Vector3(pb.min.x, pb.min.y + (pb.max.y - pb.min.y) * 0.3, (pb.min.z + pb.max.z) / 2) : new Vector3((pb.min.x + pb.max.x) / 2, pb.max.y, (pb.min.z + pb.max.z) / 2);
    let shared = 0;
    for (const [port, name] of Object.entries(nodes)) {
      const node = name === model.plug ? null : this.scene.getObjectByName(name);
      let at: Vector3;
      if (node) {
        const b = new Box3().setFromObject(node);
        at = b.getCenter(new Vector3());
        at.y = b.max.y;
      } else {
        at = plugAt.clone();
        at.z += (shared++ - 1) * 0.008;
      }
      anchors.set(port, at.add(this.offset));
    }
    const size = box.getSize(new Vector3());
    this.shape = { anchors, size: [size.x, size.z] };
  }

  /**
   * Turns the arm to a pose `[J1 deg, J2 deg, J3 mm, J4 deg]` (lab-bench B-R12). Every joint
   * turns or slides about the local +Y of its node (Martin's `robot.json`); the root scale
   * is 0.001, so J3 is in the node's own millimetres.
   */
  moveJoints(pose: readonly number[]) {
    this.joints.forEach(({ node, rest }, i) => {
      const v = pose[i] ?? 0;
      if (i === 2) node.position.set(rest.x, rest.y + v, rest.z);
      else node.quaternion.setFromAxisAngle(AXIS_Y, (v * Math.PI) / 180);
    });
  }

  /** Lights the lamps and flips the switches that are on. */
  show(on: Record<string, boolean>) {
    // An unlit lamp is a dark lens; a lit one glows (the inspector also says On or Off).
    for (const [name, mats] of this.lamps)
      for (const { mat, lens } of mats) {
        mat.color.copy(lens).multiplyScalar(on[name] ? 1 : 0.22);
        mat.emissive.set(on[name] ? PILOT_ON : "#000000");
        mat.emissiveIntensity = on[name] ? 2.4 : 0;
      }
    for (const [name, t] of this.toggles) t.node.quaternion.copy(t.rest).multiply(on[name] ? TOGGLE_ON : IDENTITY);
    for (const [name, mats] of this.pushes)
      for (const { mat, lens } of mats) {
        mat.emissive.copy(lens);
        mat.emissiveIntensity = on[name] ? 1.6 : 0;
      }
  }
}

/** A device model on the bench (lab-bench B-R3 v2): Martin's robot arm or PLC bench. */
export function GlbDevice({
  model,
  nodes,
  on,
  pose,
  onReady,
}: {
  model: DeviceModel;
  /** Joint pose of an arm, `[J1 deg, J2 deg, J3 mm, J4 deg]`. */
  pose?: readonly number[];
  /** Port -> node of the model (from `portNodes`). */
  nodes: Record<string, string>;
  /** Node -> on, during a run (lamps lit, switches flipped). */
  on: Record<string, boolean>;
  onReady: (s: DeviceShape) => void;
}) {
  const gltf = useLoader(GLTFLoader, model.glb);
  const rig = useMemo(() => new DeviceRig(gltf.scene, model, nodes), [gltf, model, nodes]);
  useEffect(() => onReady(rig.shape), [rig, onReady]);
  useEffect(() => rig.show(on), [rig, on]);
  useEffect(() => rig.moveJoints(pose ?? [0, 0, 0, 0]), [rig, pose]);
  return <primitive object={rig.scene} position={rig.offset} />;
}

/** Name of the nearest panel input (a switch `sw_I<n>` or a button `btn_on`, `btn_off`) above a picked mesh. */
export function switchNode(o: Object3D | null): string | null {
  for (let n = o; n; n = n.parent) if (/^(sw_I\d+|btn_on|btn_off)$/.test(n.name)) return n.name;
  return null;
}

/** Generic models of devices without a board model. */
export function GenericDevice({ kind, pins, onReady }: { kind: DeviceKind; pins: string[]; onReady: (s: DeviceShape) => void }) {
  const size = kind === "fpga" ? [0.12, 0.1] : kind === "plc" ? [0.12, 0.09] : kind === "robot" ? [0.12, 0.12] : kind === "host" ? [0.085, 0.056] : [0.07, 0.054];
  const [w, d] = size as [number, number];
  // Header pins along the back edge (a row per 20 pins), as cable anchors.
  const anchors = useMemo(() => {
    const a: Anchors = new Map();
    const perRow = Math.max(1, Math.min(pins.length, Math.floor(w / (2.54 * MM)) - 2));
    pins.forEach((p, i) => {
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      a.set(p, new Vector3(-w / 2 + 0.006 + col * 2.54 * MM, kind === "plc" ? 0.072 : 0.01, -d / 2 + 0.004 + row * 2.54 * MM));
    });
    return a;
  }, [pins, w, d, kind]);
  useEffect(() => onReady({ anchors, size: [w, d] }), [anchors, onReady, w, d]);

  if (kind === "plc") {
    return (
      <group>
        <Box size={[w, 0.07, d]} at={[0, 0.035, 0]} color="#c9ccd1" />
        <Box size={[w * 0.92, 0.004, d * 0.25]} at={[0, 0.072, -d * 0.34]} color="#3a6b3a" />
        <Box size={[w * 0.92, 0.004, d * 0.25]} at={[0, 0.072, d * 0.34]} color="#3a6b3a" />
        <Box size={[w * 0.4, 0.003, d * 0.25]} at={[-w * 0.2, 0.0715, 0]} color="#1b1f24" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Box key={i} size={[0.004, 0.002, 0.004]} at={[w * 0.08 + i * 0.008, 0.0715, 0]} color={i % 2 ? "#30d158" : "#ffd60a"} />
        ))}
      </group>
    );
  }
  if (kind === "robot") {
    // A desktop arm folded at its rest pose, inside its 120 mm footprint (generic, until
    // Martin's robot models are in the repo).
    return (
      <group>
        <Cyl r={0.05} h={0.016} at={[0, 0.008, 0]} color="#3a3f45" />
        {/* I/O connector strip at the back, where the cables plug in. */}
        <Box size={[w - 0.008, 0.009, 0.008]} at={[0, 0.0045, -d / 2 + 0.004]} color="#1a1a1a" />
        <Cyl r={0.03} h={0.07} at={[0, 0.051, 0]} color="#e5e7ea" />
        <Box size={[0.03, 0.03, 0.036]} at={[0, 0.098, 0]} color="#d5d8dc" />
        <Box size={[0.085, 0.022, 0.03]} at={[0.022, 0.12, 0]} color="#f2f2f2" />
        <Cyl r={0.012} h={0.034} at={[0.054, 0.098, 0]} color="#d5d8dc" />
        <Cyl r={0.005} h={0.03} at={[0.054, 0.068, 0]} color="#9aa0a6" metal={0.8} />
      </group>
    );
  }
  const board = kind === "fpga" ? PCB.fpga : kind === "host" ? PCB.host : PCB.mcu;
  return (
    <group>
      <Box size={[w, 0.0016, d]} at={[0, 0.0008, 0]} color={board} />
      <Box size={[Math.min(0.02, w * 0.3), 0.0016, Math.min(0.02, d * 0.3)]} at={[0, 0.0024, 0.004]} color="#16181b" />
      <Box size={[Math.min(w - 0.008, 0.06), 0.0085, 0.0025]} at={[0, 0.0058, -d / 2 + 0.004]} color="#1a1a1a" />
      <Box size={[Math.min(w - 0.008, 0.06), 0.0085, 0.0025]} at={[0, 0.0058, d / 2 - 0.004]} color="#1a1a1a" />
      {kind === "host" && <Box size={[0.012, 0.012, 0.016]} at={[w / 2 - 0.008, 0.0076, 0]} color="#b8bcc2" metal={0.7} />}
    </group>
  );
}

/** Every part on a 30 mm module plate; the live state animates it (lab-bench B-R6). */
export function PartModel({ part, value }: { part: Part; value: string | null }) {
  const on = value !== null && value !== "false" && value !== "0";
  const level = value !== null && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) / 1023 : on ? 1 : 0;
  const rotor = useRef<Group>(null);
  const buzz = useRef<Mesh>(null);
  useFrame((_, dt) => {
    if (rotor.current && part.kind === "motor" && on) rotor.current.rotation.y += dt * 18;
    if (buzz.current && part.kind === "buzzer") buzz.current.scale.setScalar(on ? 1 + 0.06 * Math.sin(performance.now() / 30) : 1);
  });
  const plate = <Box size={[PART_HALF * 2, 0.0016, PART_HALF * 2]} at={[0, 0.0008, 0]} color={part.kind === "temp" || part.kind === "distance" || part.kind === "light" ? PCB.module : "#2b3036"} />;
  const k: PartKind = part.kind;
  switch (k) {
    case "led": {
      const c = LED[part.color ?? "red"];
      return (
        <group>
          {plate}
          <Cyl r={0.0027} h={0.006} at={[0, 0.0046, 0]} color={c} />
          <mesh position={[0, 0.0076, 0]}>
            <sphereGeometry args={[0.0027, 20, 12]} />
            <meshStandardMaterial color={c} emissive={c} emissiveIntensity={on ? 3 : 0} transparent opacity={0.92} />
          </mesh>
          {on && <pointLight position={[0, 0.012, 0]} color={c} intensity={0.08} distance={0.12} />}
        </group>
      );
    }
    case "button":
      return (
        <group>
          {plate}
          <Box size={[0.012, 0.0035, 0.012]} at={[0, 0.0034, 0]} color="#1b1d20" />
          <Cyl r={0.0035} h={0.003} at={[0, on ? 0.0058 : 0.0068, 0]} color="#d55e00" />
        </group>
      );
    case "switch":
    case "limit":
      return (
        <group>
          {plate}
          <Box size={[0.016, 0.008, 0.008]} at={[0, 0.0056, 0]} color={k === "limit" ? "#2c2f34" : "#3b3f45"} />
          <group position={[0, 0.0096, 0]} rotation={[0, 0, on ? -0.5 : 0.5]}>
            <Box size={[k === "limit" ? 0.016 : 0.0022, k === "limit" ? 0.0015 : 0.009, 0.0022]} at={[0, k === "limit" ? 0 : 0.0045, 0]} color="#c9ccd1" metal={0.8} rough={0.3} />
          </group>
          {k === "limit" && <Cyl r={0.0022} h={0.003} at={[0.009, 0.011, 0]} color="#8a8f96" />}
        </group>
      );
    case "pot":
      return (
        <group>
          {plate}
          <Cyl r={0.008} h={0.006} at={[0, 0.0046, 0]} color="#1f4f7a" />
          <group position={[0, 0.0105, 0]} rotation={[0, -level * 4.7 + 2.35, 0]}>
            <Cyl r={0.006} h={0.008} at={[0, 0, 0]} color="#1b1d20" />
            <Box size={[0.001, 0.0082, 0.005]} at={[0, 0, 0.003]} color="#f2f2f2" />
          </group>
        </group>
      );
    case "buzzer":
      return (
        <group>
          {plate}
          <mesh ref={buzz} position={[0, 0.006, 0]}>
            <cylinderGeometry args={[0.006, 0.006, 0.009, 28]} />
            <meshStandardMaterial color="#111214" />
          </mesh>
        </group>
      );
    case "relay":
      return (
        <group>
          {plate}
          <Box size={[0.019, 0.015, 0.015]} at={[0, 0.0091, -0.002]} color="#1f5fa8" />
          <mesh position={[0.012, 0.0035, 0.012]}>
            <sphereGeometry args={[0.0018, 12, 8]} />
            <meshStandardMaterial color="#ff3b30" emissive="#ff3b30" emissiveIntensity={on ? 3 : 0} />
          </mesh>
        </group>
      );
    case "motor":
      return (
        <group>
          {plate}
          <Cyl r={0.012} h={0.022} at={[0, 0.0126, 0]} color="#9aa0a6" metal={0.6} />
          <group ref={rotor} position={[0, 0.026, 0]}>
            <Box size={[0.024, 0.002, 0.004]} at={[0, 0, 0]} color="#e69f00" />
          </group>
        </group>
      );
    case "temp":
      return (
        <group>
          {plate}
          <mesh position={[0, 0.006, 0]} rotation={[0, 0, 0]}>
            <cylinderGeometry args={[0.0025, 0.0025, 0.005, 20, 1, false, 0, Math.PI]} />
            <meshStandardMaterial color="#111214" />
          </mesh>
          {[-0.0013, 0, 0.0013].map((x) => (
            <Box key={x} size={[0.0004, 0.003, 0.0004]} at={[x, 0.0028, 0]} color="#c9ccd1" metal={0.9} />
          ))}
        </group>
      );
    case "light":
      return (
        <group>
          {plate}
          <Cyl r={0.0025} h={0.0015} at={[0, 0.0024, 0]} color="#d98a2b" />
        </group>
      );
    case "distance":
      return (
        <group>
          {plate}
          {[-0.0065, 0.0065].map((x) => (
            <group key={x} rotation={[Math.PI / 2, 0, 0]} position={[x, 0.0075, 0.004]}>
              <Cyl r={0.0055} h={0.008} at={[0, 0, 0]} color="#b8bcc2" metal={0.8} />
            </group>
          ))}
        </group>
      );
  }
}

/** A prop (lab-bench B-R13): a plain solid of the chosen shape and size, resting on the bench. */
export function PropModel({ prop, color }: { prop: Prop; color: string }) {
  const [w, d, h] = [prop.w * MM, prop.d * MM, prop.h * MM];
  return (
    <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
      {prop.shape === "box" ? <boxGeometry args={[w, h, d]} /> : prop.shape === "cylinder" ? <cylinderGeometry args={[w / 2, w / 2, h, 40]} /> : <sphereGeometry args={[w / 2, 40, 28]} />}
      <meshStandardMaterial color={color} roughness={0.6} metalness={0.05} />
    </mesh>
  );
}

/** Material helper for the selection outline under an item. */
export function Footprint({ w, d, color, opacity }: { w: number; d: number; color: string; opacity: number }) {
  return (
    <mesh position={[0, 0.0003, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
      <planeGeometry args={[w, d]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

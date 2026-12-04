"use client";

// Martin's Blender model of a board in the 3D view: hover a pin for its name and use,
// click to select it; LEDs light up and output pins glow while the program drives
// them. Pins are found by their object names (`pin_<id>`), LEDs by `led_<id>`.
import { useFrame, useLoader } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { Box3, Color, Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { onChipPins, type BoardModel, type PinoutPin } from "@/lib/models";
import type { Playback } from "@/lib/program";
import { tokenColor } from "@/lib/tokens";

// Overlays use the design tokens: output on = signal/on, hover = accent,
// selected = focus ring. LEDs keep their own physical colour from the model.
const ON = () => tokenColor("color-signal-on", "#009e73");
const SELECT = () => tokenColor("color-focus-ring", "#b8a4ff");
const HOVER = () => tokenColor("color-accent-default", "#75d9d0");

interface PinBox {
  pin: PinoutPin;
  centre: Vector3;
  size: Vector3;
}

const NONE: Set<string> = new Set();

/** The board's own copy of the model: LED materials it can light, pin outlines. */
class BoardRig {
  readonly scene: Object3D;
  readonly boxes: PinBox[] = [];
  private readonly leds: { chipPin: string | null; materials: MeshStandardMaterial[] }[] = [];

  constructor(source: Object3D, model: BoardModel) {
    this.scene = source.clone(true);
    this.scene.updateMatrixWorld(true);
    for (const led of model.pinout.leds) {
      const node = this.scene.getObjectByName(led.node);
      if (!node) continue;
      const materials: MeshStandardMaterial[] = [];
      node.traverse((o) => {
        if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) {
          o.material = o.material.clone();
          materials.push(o.material as MeshStandardMaterial);
        }
      });
      this.leds.push({ chipPin: led.chipPin, materials });
    }
    for (const pin of model.pinout.pins) {
      const node = this.scene.getObjectByName(pin.node);
      if (!node) continue;
      const box = new Box3().setFromObject(node);
      this.boxes.push({ pin, centre: box.getCenter(new Vector3()), size: box.getSize(new Vector3()) });
    }
    this.reset();
  }

  /** Every LED off, except LEDs with no chip pin (power), which stay lit. */
  reset(): void {
    for (const l of this.leds) this.set(l.materials, l.chipPin === null, 0.6);
  }

  /** Lights the LEDs whose chip pin is on. */
  light(on: Set<string>): void {
    for (const l of this.leds) if (l.chipPin !== null) this.set(l.materials, on.has(l.chipPin), 2.5);
  }

  private set(materials: MeshStandardMaterial[], lit: boolean, intensity: number): void {
    for (const m of materials) {
      m.emissive = lit ? m.color.clone() : new Color(0, 0, 0);
      m.emissiveIntensity = lit ? intensity : 0;
    }
  }
}

/** Name of the nearest ancestor that is a pin object, if any. */
function pinNode(o: Object3D | null): string | null {
  for (let n = o; n; n = n.parent) if (n.name.startsWith("pin_")) return n.name;
  return null;
}

export function ModelBoard({
  model,
  selected,
  onSelect,
  onHover,
  playback,
  onTime,
  onDone,
}: {
  model: BoardModel;
  selected: string | null;
  onSelect: (id: string) => void;
  onHover: (pin: PinoutPin | null) => void;
  playback: Playback | null;
  onTime: (ns: number) => void;
  onDone: () => void;
}) {
  const gltf = useLoader(GLTFLoader, model.glb);
  const [hover, setHover] = useState<string | null>(null);
  const [glowing, setGlowing] = useState<Set<string>>(NONE);
  const clock = useRef({ ns: 0, last: 0, done: false, key: "" });
  const rig = useMemo(() => new BoardRig(gltf.scene, model), [gltf, model]);

  // New run (or stop): back to the start, LEDs off.
  useEffect(() => {
    clock.current = { ns: 0, last: 0, done: false, key: "" };
    rig.reset();
  }, [playback, rig]);

  useFrame((_, delta) => {
    const c = clock.current;
    if (!playback || c.done) return;
    c.ns = Math.min(c.ns + Math.min(delta * 1e9, 100_000_000), playback.endNs);
    const on = onChipPins(playback.events, playback.pinOf, c.ns);
    rig.light(on);
    const key = [...on].sort().join();
    if (key !== c.key) {
      c.key = key;
      setGlowing(on);
    }
    const now = performance.now();
    if (now - c.last > 100 || c.ns >= playback.endNs) {
      c.last = now;
      onTime(c.ns);
    }
    if (c.ns >= playback.endNs) {
      c.done = true;
      onDone();
    }
  });

  const scene = rig.scene;
  const boxes = rig.boxes;
  const shown = playback ? glowing : NONE;
  const byNode = useMemo(() => new Map(model.pinout.pins.map((p) => [p.node, p])), [model]);

  return (
    <group>
      <primitive
        object={scene}
        onPointerMove={(e: { object: Object3D; stopPropagation: () => void }) => {
          e.stopPropagation();
          const name = pinNode(e.object);
          if (name !== hover) {
            setHover(name);
            onHover(name ? (byNode.get(name) ?? null) : null);
          }
        }}
        onPointerOut={() => {
          setHover(null);
          onHover(null);
        }}
        onClick={(e: { object: Object3D; stopPropagation: () => void }) => {
          const name = pinNode(e.object);
          const pin = name ? byNode.get(name) : undefined;
          if (pin) {
            e.stopPropagation();
            onSelect(pin.aliasOf ?? pin.id);
          }
        }}
      />
      {/* Highlights over pins: selected, hovered, or driven on by the program. */}
      {boxes.map(({ pin, centre, size }) => {
        const isSel = selected !== null && (pin.id === selected || pin.aliasOf === selected);
        const isHover = hover === pin.node;
        const isOn = pin.chipPin !== null && shown.has(pin.chipPin);
        if (!isSel && !isHover && !isOn) return null;
        return (
          <mesh key={pin.node} position={[centre.x, centre.y + size.y / 2 + 0.0004, centre.z]} raycast={() => null}>
            <boxGeometry args={[size.x * 1.15, 0.0008, size.z * 1.15]} />
            <meshBasicMaterial
              color={isSel ? SELECT() : isHover ? HOVER() : ON()}
              transparent
              opacity={isOn && !isSel && !isHover ? 0.9 : 0.75}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

# Synapse Engine API (contract, v1 draft)

Owner: Martin. Consumers: the web IDE and virtual lab (G2–G6), the Qt desktop app
(G7), Hell's virtual devices (F7). Status: draft, 2026-11-27. Breaking changes bump the
version and are announced in the daily sync.

Crates: `synapse-engine-core` (kernel, F1) and `synapse-engine` (scenes, registry, JSON
and WASM API, F2). Errors: `docs/errors/engine.md` (`NE1201`–`NE1205`). Scene schema:
`spec/schemas/scene.schema.json`. Example scene: `scenes/blink.scene.json`.

## 1. Plugging a device in (Rust, for F7)

Implement `synapse_engine_core::VirtualDevice` and register a factory under a kind name:

```rust
use synapse_engine::{DeviceRegistry, scene::SceneValue};
use synapse_engine_core::{Value, VirtualDevice, StateHasher};

pub trait VirtualDevice {
    fn id(&self) -> &str;
    fn step_to(&mut self, t_ns: u64);                    // advance to the end of the step
    fn set_input(&mut self, port: &str, value: Value);   // only when the bus value changed
    fn drain_outputs(&mut self) -> Vec<(String, Value)>; // changes since the last call
    fn boxed_clone(&self) -> Option<Box<dyn VirtualDevice>> { None } // needed for rewind
    fn hash_into(&self, _h: &mut StateHasher) {}         // device state in the state hash
}

let mut reg = DeviceRegistry::builtin();
reg.register("avr-uno", |id, params| { /* build from params */ todo!() });
let session = synapse_engine::Session::load_with(scene_json, &reg)?;
```

Per step `[t0, t1)` the kernel: applies inputs due at `t0`, calls `set_input` for mapped
inputs that changed, runs the systems, calls `step_to(t1)`, publishes `drain_outputs`
(port → mapped signal, or `<device id>.<port>`), and commits all writes at `t1`.
`Value` is `Bool(bool) | Int(i64) | Real(f64)`. A signal keeps the type of its first
write (`NE1202`). A device returning `None` from `boxed_clone` makes rewind `NE1204`.

## 2. JavaScript (WASM)

Build: `wasm-pack build crates/synapse-engine --target web`. Every method returns a JSON
string: `{"ok": true, ...}` or `{"ok": false, "error": {"kind": "engine", "code",
"message"}}`. Times and steps are numbers (exact up to 2^53).

| Call | Result fields |
|---|---|
| `new SceneEngine(sceneJson)` | throws the error JSON when the scene is invalid (`NE1205`, `NE1201`) |
| `step(n)` / `runUntil(tNs)` | `step`, `t_ns` |
| `inject(tNs, signal, valueJson)` | `step`, `t_ns`; applied at the first step starting at or after `tNs` |
| `state()` | `step`, `t_ns`, `hash` (16 hex digits), `signals` (name → value) |
| `trace(from)` | `changes` (`t_ns`, `name`, `value`), `next` (pass it on the next poll) |
| `entities()` | `entities`: `id`, `name`, `position`, `rotation` (quaternion xyzw), `scale`, `shape`, `color` (indicator applied) |
| `rewind(step)` | `step`, `t_ns` (`NE1203`, `NE1204`) |
| `snapshots()` | `steps` |
| `replay(cell)` | `replay`: a `synapse-protocol` replay file (device `twin`, kind `SIG`) |
| `sceneSchema()` | the scene JSON Schema text |

`entities()` applies `motion` bindings: an entity's position on its axis is its
scene position plus `scale * signal` (v1.1, see `scenes/bottling.scene.json`).

Typical render loop: every animation frame call `runUntil(simTime)`, then
`entities()` to update meshes and `trace(next)` for the scope and the signal panel.

## 3. Qt desktop (G7)

The Qt app links the same Rust crates natively (C ABI or a thin C++ wrapper over
`synapse_engine::Session`), so the desktop and the browser run the same kernel and
produce the same state hashes. The wrapper is part of G7.

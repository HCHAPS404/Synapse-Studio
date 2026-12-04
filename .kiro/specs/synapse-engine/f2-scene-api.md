# Requirements and design: engine API and `.scene.json` (Phase F, task F2)

Status: DRAFT v0.1 (2026-11-27). Owner: Martin. Reviewer: Hell. Builds on F1
(`requirements.md`). Contracts from `docs/martin.md`: "Engine WASM API" and "`.scene.json`
format".

## Requirements

| Id | Requirement | Acceptance |
|---|---|---|
| S-R1 | `.scene.json` format v1: `format: "synapse-scene"`, `version: 1`, name, engine settings (step, seed, snapshots), declared signals with type and initial value, entities (id, name, transform, visual shape and colour, optional indicator bound to a signal), devices (id, kind, params, input and output port maps), scheduled inputs. Unknown fields are refused | JSON Schema `spec/schemas/scene.schema.json` generated from the Rust types; a test fails when the committed file drifts |
| S-R2 | Loading checks: format and version, unique ids (entities, devices, signals), known device kind, inputs only to declared signals, values that fit the declared type (an integer is accepted for a real). Any failure is `NE1205` naming the item | one test per failure |
| S-R3 | Device registry: device kinds are created by name through factories; F7 registers `avr-uno`, `rp2040` and others without changing the loader. Built-in kind `blinker` (generic test device) | `scenes/blink.scene.json` loads and its lamp toggles every 500 ms |
| S-R4 | JSON API (plain Rust, wrapped by wasm-bindgen on `wasm32`): `load`, `step(n)`, `runUntil(tNs)`, `inject(tNs, signal, valueJson)`, `state()` (step, time, hash as 16 hex digits, signals), `trace(from)` (incremental), `entities()` (transforms, shapes, colours resolved from indicators), `rewind(step)`, `snapshots()`, `replay(cell)` (the trace as a `synapse-protocol` replay file). Every call returns `{"ok": true, ...}` or `{"ok": false, "error": {"kind": "engine", "code", "message"}}`; none panics on bad input | API tests; a proptest that random JSON never panics the loader |
| S-R5 | Same scene and same calls give the same state hash (F1 ENG-1 through the API); rewind through the API gives the same hash | proptest |

Times cross the JS boundary as numbers (exact to 2^53 ns, about 104 days).

## Design

Crate `crates/synapse-engine`: `scene.rs` (serde + schemars types, `validate`),
`components.rs` (`SceneId`, `Transform`, `Visual`, `Indicator` as kernel components),
`devices.rs` (`DeviceRegistry`, `Blinker`), `api.rs` (`Session` and JSON functions),
`wasm.rs` (class `SceneEngine`, wasm32 only; the only module where `unsafe_code` is
allowed, as in `neuron-wasm`). Declared signals are injected at `t = 0` with their
initial value (default false/0/0.0), so their type is fixed before any system runs.

## Addendum v1.1 (F8, 2026-11-28): models and motion

Backward compatible (both fields are optional, `version` stays 1):

- `models`: machine models from `synapse-engine-models` (`cylinder`, `conveyor` with
  `items` and `sensors`, `gripper`, `dc_motor`, `stepper`, `servo`, `adc`). One entity
  per model; one system per model kind in a fixed order (cylinder, dc_motor, stepper,
  servo, gripper, conveyor, adc). Checks (`NE1205`): a cylinder needs `coil` or both
  bistable coils; positive sizes, speeds and times; items on the belt; unique names.
- `entities[].motion`: `{signal, axis, scale}` moves an entity along one axis by
  `scale * signal` (for example a bottle following `bottle_a.position_um`).
- Built-in device kind `bottling_controller` (`fill_ms`): generic stand-in for the
  route A PLC program until F7.

## Error code

| Code | Meaning |
|---|---|
| NE1205 | invalid scene file |

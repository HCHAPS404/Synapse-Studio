# Tasks: Synapse Engine kernel (F1)

Order: each task ends with tests green and fmt/clippy clean. Work stays local until
Martin asks to push; then `docs/kiro-log.md`, roadmap row and a signed commit.

| Id | Task | Requirements | Status |
|---|---|---|---|
| F1.1 | Crate skeleton, `EngineError` (`NE1201`–`NE1204`), `docs/errors/engine.md`, `neuron explain` lookup | K-R11 | done (local) |
| F1.2 | Clock, `StateHasher`, seeded `Rng` | K-R1, K-R6, K-R7 | done (local) |
| F1.3 | World, entities, typed component stores, ordered iteration | K-R2 | done (local) |
| F1.4 | Signal bus with staged writes, type check, trace; systems in order | K-R3, K-R4, K-R10 | done (local) |
| F1.5 | Input journal and boundary rule | K-R5 | done (local) |
| F1.6 | `VirtualDevice` trait, mapping, stub blinker | K-R9 | done (local) |
| F1.7 | Snapshots, ring, `rewind_to`, branching inputs | K-R8 | done (local) |
| F1.8 | Property tests ENG-1, ENG-2, ENG-3; wasm32 build check | all | done (local) |
| F1.9 | Review by Hell; then kiro-log entry, roadmap row, push to `develop` when Martin says so | — | todo |
| F2.1 | `.scene.json` v1 types, checks (`NE1205`), schema export and drift test | S-R1, S-R2 | done (local) |
| F2.2 | Device registry with the built-in `blinker` | S-R3 | done (local) |
| F2.3 | JSON API `Session` and wasm-bindgen class `SceneEngine`; contract `spec/engine/api.md` | S-R4 | done (local) |
| F2.4 | Determinism and rewind through the API (proptest); `scenes/blink.scene.json` | S-R5 | done (local) |
| F4.1 | DH arms, FK, Jacobian, LM IK with restarts; analytic SCARA | KIN-R1–R4 | done (local) |
| F4.2 | Trapezoid, synchronised PTP, linear motion | KIN-R5–R7 | done (local) |
| F4.3 | S-curve profile, circular arc, analytic 6-axis IK | — | S-curve and arc done (local; 4 new tests: limits incl. jerk, circle through 3 points, arm follows an arc); analytic 6-axis IK not needed (numeric IK meets the acceptance) |
| F6.1 | Cylinder + valves + reeds, DC motor, stepper, servo, ADC | M-R1–R5 | done (local) |
| F5.1 | Conveyor with beam sensors, gripper (F5 acceptance) | M-R6, M-R7 | done (local) |
| F5.2 | 3D rigid bodies, contacts, friction (Rapier as oracle) | — | todo |
| F5.3 | Belt contact (no overlap), stoppers, gravity drop | M-R8–M-R10 | done (2026-12-04; hand-computed tests and the `items_never_overlap` proptest) |
| F6.2 | Distance sensor, thermal body, transducer, threshold switch, encoder, DC motor angle | M-R11–M-R15 | done (2026-12-04; one hand-computed test each) |
| F3.3 | `spin` binding, signal UI hints, lab inputs (switches, sliders) and readings, `scenes/sensor_bench.scene.json`; cosmetic Force removed; one `entities()` call per frame | M-R16, M-R17 | done (2026-12-04) |
| F3.1 | `/lab` page: WASM engine + Three.js entities, controls, signals | — | done (local, not seen in a browser by the agent) |
| F3.2 | Overlays, gizmos, Web Worker, 60 fps on the bottling scene | — | todo |
| F8.1 | Route A bottling scene: `models` and `motion` in `.scene.json`, `bottling_controller`, `scenes/bottling.scene.json`, scene picker in `/lab` | — | done (local) |
| F8.2 | Routes B (legacy Ladder), C (FPGA + robot), D (bare-metal debug), free builder, fault injection | — | todo (B–D need F7 with Hell) |

## Decision DG-1 (Martin, 2026-11-27; to confirm with Hell)

Desktop and 3D modelling app: **Qt** (G7), linking the same Rust crates natively so the
desktop and the browser run one kernel. Web viewer: React with WebGL (Three.js). UI
design in Figma (G1).

## Results of F2 (2026-11-27, local, not pushed)

Crate `crates/synapse-engine`: `scene.rs` (format v1, `deny_unknown_fields`, checks),
`components.rs`, `devices.rs` (`DeviceRegistry`, `Blinker`), `api.rs` (`Session`), `wasm.rs`
(`SceneEngine`, `sceneSchema`). Schema `spec/schemas/scene.schema.json` (generated with
`cargo run -p synapse-engine --example export_schema`), scene `scenes/blink.scene.json`,
contract `spec/engine/api.md`, `NE1205`. Tests: 9 integration (schema drift, every scene
loads, exact lamp toggle times, indicator colours, every API call, error codes, 11 invalid
scenes) incl. 2 proptests (loader never panics; same hash and rewind through the API), 2
doctests. Clippy clean natively and for wasm32. Smoke test from Node.js on the
`wasm-pack` build: load, run, colours, rewind hash, `NE1205`, schema.

## Results of F1.1 to F1.8 (2026-11-27, local, not pushed)

New crate `crates/synapse-engine-core` (only dependency `thiserror`):
`hash.rs` (FNV-1a 64, typed length-prefixed writes), `rng.rs` (SplitMix64),
`world.rs` (monotonic `Entity` ids, type-erased stores in registration order,
`BTreeMap` per store so iteration is in id order), `signal.rs` (`Value` bool/int/real,
staged bus, `NE1202`, change trace), `device.rs` (`VirtualDevice`, `DeviceMap`,
unmapped outputs published as `<id>.<port>`), `engine.rs` (fixed step order: inputs,
device feed on change, systems, device step and outputs, commit; snapshot ring;
`rewind_to`; `state_hash`). Errors `NE1201`–`NE1204` in `docs/errors/engine.md`, the
catalogue (`spec/language/10-diagnostics.md`, new range `NE12xx`) and `neuron explain`;
the catalogue test now scans the engine sources.

Tests: 19 integration tests in `tests/kernel.rs` (one per error code, the input
boundary rule, the journal order, a blinking device with exact toggle times, input
edges, branching after a rewind) of which 7 are proptests (K-R1, K-R2, K-R6, ENG-1,
ENG-2 twice, ENG-3), 4 unit tests (FNV-1a and SplitMix64 reference values) and 9
doctests. Clippy `-D warnings` clean. Not done here: the F2 WASM bindings; adapters
for the AVR and RP2040 simulators (F7, Hell).

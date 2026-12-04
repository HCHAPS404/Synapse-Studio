# Requirements: Synapse Engine kernel (Phase F, task F1)

Status: DRAFT v0.1 (2026-11-27). Owner: Martin. Reviewer: Hell. Roadmap row F1;
guide `docs/martin.md`. Later tasks (F2 API and `.scene.json`, F3 renderer, F4–F6
models, F7 virtual devices) build on this kernel and get their own sections here.

## Context

The digital twin must run every scene the same way on every run, in the browser
(WASM) and natively, because the virtual lab, replays (F9) and the co-simulation with
Hell's virtual MCUs (F7) compare traces step by step. The kernel is the part that owns
time, state, signals and history. It has no rendering, no physics and no I/O; those
plug in as systems and devices.

## User stories

- As a judge, I want a scene to behave identically every time I press Play, so that a
  guided tour shows the same result as the video.
- As a control engineer, I want to pause, rewind to an earlier moment and replay, so
  that I can inspect what led to a fault.
- As Hell (F7), I want one trait to plug the AVR and RP2040 simulators into the twin,
  stepped by simulated time, with inputs and outputs as named signals.
- As Martin (F3–F6), I want to add physics, kinematics and drive models as systems
  without changing the kernel.

## Requirements

| Id | Requirement | Acceptance |
|---|---|---|
| K-R1 | Fixed-step clock in integer nanoseconds: step size `dt_ns > 0`, step counter, simulated time `t_ns = step * dt_ns`; no wall clock anywhere in the kernel | `dt_ns = 0` is `NE1201`; after N steps `t_ns == N * dt_ns` (property) |
| K-R2 | World of entities and components: entity ids allocated monotonically and never reused in a run; components of any user type that is `Clone`, comparable for hashing and `'static`; insert, get, get_mut, remove, despawn; iteration in ascending entity id | iteration order is the id order regardless of insertion order (property) |
| K-R3 | Systems run once per step in registration order. Systems are stateless (`&self`); all state lives in the world, so a snapshot captures everything | a system registered first always observes the state before a system registered second |
| K-R4 | Signal bus: named signals of type bool, integer (i64) or real (f64). Writes in a step are staged and become visible at the start of the next step (double buffer), so the result does not depend on the order in which systems read. Writing a signal with a different type than its first write is `NE1202` | two systems that read and write the same signals give the same state whatever their order (property); type change is `NE1202` |
| K-R5 | External inputs: `inject(t_ns, signal, value)` schedules a value; it is applied at the start of the first step whose start time is `>= t_ns`. Injected inputs are journaled | injecting at a time inside a step applies it at the next step boundary; the journal lists every input in time order |
| K-R6 | Seeded random number generator owned by the world (part of state and snapshots); no other randomness | same seed gives the same draws; different seeds differ (property over seeds) |
| K-R7 | State hash: 64-bit hash over time, step, RNG, entities, every component in id order and every signal in name order; independent of hash-map iteration and of insertion order | **F1 acceptance:** same seed and same inputs give the same hash after N steps (property) |
| K-R8 | Snapshots and rewind: snapshot every `snapshot_every` steps (default 100) in a bounded ring (default 64); `rewind_to(step)` restores the nearest snapshot at or before `step` and replays the journaled inputs to `step`. A step outside the kept history is `NE1203` | **F1 acceptance:** run N, rewind to k ≤ N, run to N gives the same hash as the first run (property); rewinding before the oldest snapshot is `NE1203` |
| K-R9 | Virtual devices: a `VirtualDevice` trait (id, `step_to(t_ns)`, `set_input`, `drain_outputs`, boxed clone for snapshots). At each step the kernel feeds bus signals mapped to device inputs, advances the device to the end of the step and publishes its outputs on the bus (staged, K-R4). A device that cannot be cloned makes rewind `NE1204` | a stub blinking device toggles a bus signal with the expected period; rewind with a non-clonable device is `NE1204` |
| K-R10 | Signal trace: every committed signal change is recorded as `(t_ns, name, value)` so F2 can convert it to the replay format of `synapse-protocol` | the trace of the stub device lists one change per toggle |
| K-R11 | Portability: the crate compiles for `wasm32-unknown-unknown` and the host, with `#![forbid(unsafe_code)]`, no threads, no `std::time`, no I/O, only `thiserror` as a dependency | CI-equivalent local build for both targets; clippy `-D warnings` clean |

## Correctness criteria

- **ENG-1 (determinism).** For any seed, step size, system set and input schedule, two
  fresh runs of N steps end with the same state hash and the same signal trace.
- **ENG-2 (rewind).** For any k ≤ N within the kept history, rewinding to k and stepping
  to N yields the same hash and the same trace suffix as the uninterrupted run.
- **ENG-3 (order independence of reads).** Swapping two systems that only read signals
  and write different signals does not change the state hash.

## Out of scope (later tasks)

- WASM bindings and JS API, `.scene.json` and its schema (F2).
- Rendering, physics, kinematics, actuators and sensors (F3–F6).
- Adapters for `neuron-sim-avr` / `neuron-sim-thumb` (F7, with Hell).
- Cross-platform bit equality of transcendental float functions: the kernel only stores
  and hashes floats; models that use `sin`/`cos` must use a deterministic math library
  (decision recorded for F4).

## Open questions for review

1. Default step of 1 ms (`dt_ns = 1_000_000`) for the twin. The AVR simulator runs at
   cycle level inside `step_to`, so a coarse twin step does not reduce MCU fidelity.
2. Error codes `NE1201`–`NE1204` in a new `docs/errors/engine.md` (range `NE12xx`).

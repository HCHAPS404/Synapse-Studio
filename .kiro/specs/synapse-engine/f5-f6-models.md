# Requirements and design: machine models (Phase F, tasks F5 subset and F6)

Status: DRAFT v0.1 (2026-11-27). Owner: Martin. Reviewer: Hell. Crate
`crates/synapse-engine-models`. Every model is a kernel component plus a generic
system (`ModelSystem<T>`) that reads its input signals at the start of the step, advances
the model by `dt` and writes its output signals (visible next step, F1 K-R4).

Linear positions are integers in micrometres, integrated with an exact remainder
(`speed_um_s * dt_ns` over 1e9), so conveyor and cylinder timings are exact and the
same on every platform. Rotational models use `f64` with explicit Euler.

## Requirements

| Id | Model | Acceptance (hand-computed) |
|---|---|---|
| M-R1 | Pneumatic cylinder (double-acting with a 5/2 monostable or bistable valve, or spring return), constant speed per direction, end-of-stroke reed switches with a sensing band | 100 mm at 0.5 m/s with a 2 mm band: extended reed on at exactly 196 ms, retracted reed off at 5 ms |
| M-R2 | DC motor: `i = (V - Ke ω) / R`, `J dω/dt = Kt i - b ω` | first Euler step from rest matches the hand value; steady speed `Kt V / (R b + Kt Ke)` within 1e-6 |
| M-R3 | Stepper: one step per rising edge of `step`, direction input, steps lost above the pull-out rate | 200 steps/rev: 50 pulses give 90°; pulses faster than the limit are counted as lost |
| M-R4 | Hobby servo: target angle clamped to its range, slew-rate limited | 0 → 90° at 600°/s takes exactly 150 steps of 1 ms |
| M-R5 | Ideal ADC: `code = clamp(floor(V 2^N / Vref), 0, 2^N - 1)` | 10 bits, 5 V: 2.5 V → 512, 5 V → 1023, -1 V → 0 |
| M-R6 (F5) | Conveyor with items (radius, metal flag) and beam sensors (optical: any item; inductive: metal items only, with a range) | **F5 acceptance:** a bottle on a conveyor stops at a sensor in the same step every run (exact step and position computed by hand) |
| M-R7 (F5) | Gripper: closes in a set time; holds the part if a part is present when it finishes closing | closed and holding at the hand-computed time |

Not in this task: 3D rigid bodies with contacts and friction (F5 remainder; Rapier only
as a test oracle), rule-based electrical model (the cell compiler of Phase D already
checks voltage compatibility, `NE0801`), valve flow dynamics.

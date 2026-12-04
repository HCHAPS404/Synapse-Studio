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

## v0.2 (2026-12-04): physics on the belt, gravity, sensors, lab controls (F5.3, F6.2, F3.3)

Contact and gravity are 1-D, exact and deterministic; full 3-D rigid bodies stay out
(F5.2). Sensor chains are built from small models, each one step behind the one it
reads (K-R4): heater → `thermal` → `transducer` (V) → `adc` (code) → `threshold`.

| Id | Model / feature | Acceptance (hand-computed) |
|---|---|---|
| M-R8 (F5.3) | Conveyor contact: items never overlap; an item stops behind the one in front (`pos_behind ≤ pos_front − r_front − r_behind`) | property: after any number of steps no two items overlap; a queue behind a stopper is packed edge to edge |
| M-R9 (F5.3) | Stopper: while its signal is on, no item front passes `pos_um` | item of radius 30 mm stops with its centre at `pos − 30 mm` |
| M-R10 (F5.3) | Gravity drop: while `release` is on the body falls from `height_um` with `g` (9.80665 m/s², semi-implicit Euler, 1 ms step) and lands at 0; `release` off puts it back at the top | 0.5 m drop lands on the step the integration predicts; `landed` on, velocity 0 |
| M-R11 (F6.2) | Distance sensor on a conveyor (ultrasonic/laser): distance from the sensor to the nearest item edge upstream, `range_um` when none | item edge 100 mm before the sensor → 100 000 µm |
| M-R12 (F6.2) | Thermal body: `T += (T∞ − T)(1 − e^(−dt/τ))`, `T∞ = ambient + rise · u`, `u` = heater (bool → 1, real clamped 0..1) | after τ at full power T is ambient + rise(1 − e⁻¹) within 1e-9 |
| M-R13 (F6.2) | Transducer: `out = clamp(gain · in + offset, min, max)` (LM35-like, LDR, pressure) | 25 °C at 10 mV/°C → 0.25 V |
| M-R14 (F6.2) | Threshold with hysteresis (limit, level or thermostat switch) | on at ≥ on_above, off at ≤ off_below, holds in between |
| M-R15 (F6.2) | Quadrature encoder on an angle signal: `counts = floor(angle · 4 · ppr / 360)`; the DC motor publishes `<name>.angle_deg` | 90° at 100 ppr → 100 counts |
| M-R16 (F3.3) | `spin` binding: an entity turns about one axis by `scale · signal` radians (servo arm, motor disc) | quaternion of a 90° turn about y |
| M-R17 (F3.3) | Signal UI hints in the scene (`ui: {label, unit, min, max, step}`); the lab shows declared inputs as switches (bool) or sliders (int/real) and the rest as readings with units; the cosmetic "Force" is removed (it did not hold the value) | the sensor bench scene is driven only from the lab panel |

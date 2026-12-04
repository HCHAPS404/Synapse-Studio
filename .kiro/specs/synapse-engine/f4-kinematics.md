# Requirements and design: kinematics (Phase F, task F4)

Status: DRAFT v0.1 (2026-11-27). Owner: Martin. Reviewer: Hell. Crate
`crates/synapse-engine-kinematics` (pure Rust, `libm` for trigonometry so native and
WASM give bit-identical results, as required by F1).

## Requirements

| Id | Requirement | Acceptance |
|---|---|---|
| KIN-R1 | Serial arms from standard Denavit–Hartenberg parameters (revolute or prismatic joints, limits); forward kinematics to the flange pose | FK of a 2-link planar arm matches the hand-computed position |
| KIN-R2 | Damped least-squares numeric IK for any DH arm (6-axis): geometric Jacobian, adaptive damping, joint limits, deterministic restarts | **F4 acceptance:** FK(IK(p)) ≈ p within 1e-6 m and 1e-6 rad for poses inside the workspace (property, away from wrist singularities) |
| KIN-R3 | SCARA (two revolute arms, vertical prismatic, wrist rotation): analytic FK and IK with elbow choice; unreachable targets are errors | FK(IK(p)) ≈ p within 1e-9 (property); a point beyond reach is `Unreachable` |
| KIN-R4 | Joint limits: IK results always within limits; `within_limits` check | property over IK results |
| KIN-R5 | Trapezoidal velocity profile (triangular when the distance is short): position, velocity, acceleration at any time | ends exactly at the distance; never above v_max or a_max (property) |
| KIN-R6 | Synchronised PTP motion: all joints start and stop together and none exceeds its own limits | property |
| KIN-R7 | Linear motion: straight Cartesian line with trapezoidal timing and slerp orientation, IK per sample | every sample lies on the segment within 1e-6 m |

Not in this task (kept in the roadmap row): S-curve (jerk-limited) profile and circular
arc motion; analytic IK of a 6-axis wrist-partitioned arm (the numeric solver covers it).

## Errors

Kinematics errors are Rust values (`KinError`: `Unreachable`, `NoConvergence`,
`JointCount`); they are not user diagnostics, so they have no `NE` code. The scene layer
reports them as `NE1205` when a scene asks for an impossible target.

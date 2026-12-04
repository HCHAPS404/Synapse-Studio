//! Drives: DC motor, stepper and hobby servo.

use synapse_engine_core::{Component, StateHasher, Value};

use crate::{Inputs, Model};

/// Permanent-magnet DC motor, electrical time constant neglected:
/// `i = (V - Ke ω) / R`, `J dω/dt = Kt i - b ω` (explicit Euler).
#[derive(Debug, Clone, PartialEq)]
pub struct DcMotor {
    /// Armature resistance (Ω).
    pub r: f64,
    /// Torque constant (N·m/A).
    pub kt: f64,
    /// Back-EMF constant (V·s/rad).
    pub ke: f64,
    /// Rotor inertia (kg·m²).
    pub j: f64,
    /// Viscous friction (N·m·s/rad).
    pub b: f64,
    /// Input: armature voltage (V).
    pub voltage: String,
    /// Output: speed (rad/s).
    pub speed: String,
    /// Output: current (A).
    pub current: String,
    /// Output: shaft angle (degrees), for an encoder (M-R15).
    pub angle_out: String,
    /// State: speed (rad/s).
    pub omega: f64,
    /// State: angle (rad).
    pub angle: f64,
    /// Last current (A).
    pub amps: f64,
}

impl DcMotor {
    /// A motor at rest; outputs `<name>.speed`, `<name>.current` and `<name>.angle_deg`.
    pub fn new(name: &str, voltage: &str, r: f64, kt: f64, ke: f64, j: f64, b: f64) -> Self {
        Self {
            r,
            kt,
            ke,
            j,
            b,
            voltage: voltage.into(),
            speed: format!("{name}.speed"),
            current: format!("{name}.current"),
            angle_out: format!("{name}.angle_deg"),
            omega: 0.0,
            angle: 0.0,
            amps: 0.0,
        }
    }

    /// Steady-state speed at voltage `v`.
    pub fn steady_speed(&self, v: f64) -> f64 {
        self.kt * v / (self.r * self.b + self.kt * self.ke)
    }
}

impl Component for DcMotor {
    const NAME: &'static str = "dc_motor";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_f64(self.omega);
        h.write_f64(self.angle);
        h.write_f64(self.amps);
    }
}

impl Model for DcMotor {
    type In = f64;
    fn read(&self, i: &Inputs<'_>) -> f64 {
        i.real(&self.voltage, 0.0)
    }
    fn step(&mut self, v: f64, _t: u64, dt_ns: u64) {
        let dt = dt_ns as f64 * 1e-9;
        self.amps = (v - self.ke * self.omega) / self.r;
        let alpha = (self.kt * self.amps - self.b * self.omega) / self.j;
        self.angle += self.omega * dt;
        self.omega += alpha * dt;
    }
    fn outputs(&self) -> Vec<(String, Value)> {
        vec![
            (self.speed.clone(), Value::Real(self.omega)),
            (self.current.clone(), Value::Real(self.amps)),
            (self.angle_out.clone(), Value::Real(self.angle.to_degrees())),
        ]
    }
}

/// Stepper with a step/direction driver: one step per rising edge of `step`; a pulse
/// closer than `1 / max_pps` to the previous accepted one is lost (pull-out).
#[derive(Debug, Clone, PartialEq)]
pub struct Stepper {
    /// Full steps per revolution.
    pub steps_per_rev: i64,
    /// Highest pulse rate that is followed (pulses/s).
    pub max_pps: u64,
    /// Input: step pulse.
    pub step: String,
    /// Input: direction (true = positive).
    pub dir: String,
    /// Output: angle in degrees.
    pub angle: String,
    /// Output: lost steps.
    pub lost: String,
    /// State: position in steps.
    pub position: i64,
    /// State: lost steps.
    pub lost_steps: i64,
    last_level: bool,
    last_accept_ns: Option<u64>,
}

impl Stepper {
    /// A stepper at step 0; outputs `<name>.angle_deg` and `<name>.lost_steps`.
    pub fn new(name: &str, step: &str, dir: &str, steps_per_rev: i64, max_pps: u64) -> Self {
        Self {
            steps_per_rev,
            max_pps: max_pps.max(1),
            step: step.into(),
            dir: dir.into(),
            angle: format!("{name}.angle_deg"),
            lost: format!("{name}.lost_steps"),
            position: 0,
            lost_steps: 0,
            last_level: false,
            last_accept_ns: None,
        }
    }
}

impl Component for Stepper {
    const NAME: &'static str = "stepper";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_i64(self.position);
        h.write_i64(self.lost_steps);
        h.write_bool(self.last_level);
        h.write_u64(self.last_accept_ns.unwrap_or(u64::MAX));
    }
}

impl Model for Stepper {
    type In = (bool, bool);
    fn read(&self, i: &Inputs<'_>) -> (bool, bool) {
        (i.bool(&self.step), i.bool(&self.dir))
    }
    fn step(&mut self, (level, dir): (bool, bool), t: u64, _dt: u64) {
        if level && !self.last_level {
            let min_gap = 1_000_000_000 / self.max_pps;
            let ok = self.last_accept_ns.is_none_or(|last| t - last >= min_gap);
            if ok {
                self.position += if dir { 1 } else { -1 };
                self.last_accept_ns = Some(t);
            } else {
                self.lost_steps += 1;
            }
        }
        self.last_level = level;
    }
    fn outputs(&self) -> Vec<(String, Value)> {
        let deg = self.position as f64 * 360.0 / self.steps_per_rev as f64;
        vec![
            (self.angle.clone(), Value::Real(deg)),
            (self.lost.clone(), Value::Int(self.lost_steps)),
        ]
    }
}

/// Hobby servo: moves toward the commanded angle (clamped to its range) at most at its
/// slew rate.
#[derive(Debug, Clone, PartialEq)]
pub struct Servo {
    /// Range (degrees).
    pub min_deg: f64,
    /// Range (degrees).
    pub max_deg: f64,
    /// Slew rate (degrees/s).
    pub slew_deg_s: f64,
    /// Input: commanded angle (degrees).
    pub command: String,
    /// Output: angle (degrees).
    pub angle: String,
    /// State: angle (degrees).
    pub deg: f64,
}

impl Servo {
    /// A servo at `min_deg`; outputs `<name>.angle_deg`.
    pub fn new(name: &str, command: &str, min_deg: f64, max_deg: f64, slew_deg_s: f64) -> Self {
        Self {
            min_deg,
            max_deg,
            slew_deg_s,
            command: command.into(),
            angle: format!("{name}.angle_deg"),
            deg: min_deg,
        }
    }
}

impl Component for Servo {
    const NAME: &'static str = "servo";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_f64(self.deg);
    }
}

impl Model for Servo {
    type In = f64;
    fn read(&self, i: &Inputs<'_>) -> f64 {
        i.real(&self.command, self.deg)
    }
    fn step(&mut self, cmd: f64, _t: u64, dt_ns: u64) {
        let target = cmd.clamp(self.min_deg, self.max_deg);
        let max = self.slew_deg_s * dt_ns as f64 * 1e-9;
        let d = (target - self.deg).clamp(-max, max);
        self.deg = if (target - self.deg).abs() <= max {
            target
        } else {
            self.deg + d
        };
    }
    fn outputs(&self) -> Vec<(String, Value)> {
        vec![(self.angle.clone(), Value::Real(self.deg))]
    }
}

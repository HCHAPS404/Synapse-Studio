//! Gravity: a body dropped from a height (task F5.3, M-R10).

use synapse_engine_core::{Component, StateHasher, Value};

use crate::{Inputs, Model};

/// Standard gravity in µm/s².
pub const G_UM_S2: i64 = 9_806_650;

/// A body that falls from `height_um` while `release` is on (semi-implicit Euler:
/// velocity first, then position) and lands at 0. With `release` off it is back at the
/// top, at rest, so the drop can be repeated.
#[derive(Debug, Clone, PartialEq)]
pub struct GravityDrop {
    /// Input: release.
    pub release: String,
    /// Output: height above the floor (µm).
    pub z_out: String,
    /// Output: on the floor.
    pub landed_out: String,
    /// Output: falling speed (m/s).
    pub speed_out: String,
    /// Start height (µm).
    pub height_um: i64,
    /// Gravity (µm/s²).
    pub g_um_s2: i64,
    /// State: height (µm, real so the integration does not lose sub-micrometre steps).
    pub z: f64,
    /// State: velocity (µm/s, downwards positive).
    pub v: f64,
}

impl GravityDrop {
    /// A body held at `height_um`; outputs `<name>.z_um`, `<name>.landed`, `<name>.speed`.
    pub fn new(name: &str, release: &str, height_um: i64, g_um_s2: i64) -> Self {
        Self {
            release: release.into(),
            z_out: format!("{name}.z_um"),
            landed_out: format!("{name}.landed"),
            speed_out: format!("{name}.speed"),
            height_um,
            g_um_s2,
            z: height_um as f64,
            v: 0.0,
        }
    }

    /// On the floor.
    pub fn landed(&self) -> bool {
        self.z <= 0.0
    }
}

impl Component for GravityDrop {
    const NAME: &'static str = "drop";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_f64(self.z);
        h.write_f64(self.v);
    }
}

impl Model for GravityDrop {
    type In = bool;
    fn read(&self, i: &Inputs<'_>) -> bool {
        i.bool(&self.release)
    }
    fn step(&mut self, release: bool, _t: u64, dt_ns: u64) {
        if !release {
            self.z = self.height_um as f64;
            self.v = 0.0;
            return;
        }
        if self.landed() {
            return;
        }
        let dt = dt_ns as f64 * 1e-9;
        self.v += self.g_um_s2 as f64 * dt;
        self.z -= self.v * dt;
        if self.z <= 0.0 {
            self.z = 0.0;
            self.v = 0.0;
        }
    }
    fn outputs(&self) -> Vec<(String, Value)> {
        vec![
            (self.z_out.clone(), Value::Int(self.z.round() as i64)),
            (self.landed_out.clone(), Value::Bool(self.landed())),
            (self.speed_out.clone(), Value::Real(self.v * 1e-6)),
        ]
    }
}

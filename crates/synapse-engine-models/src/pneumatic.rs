//! Pneumatic cylinder with its directional valve and reed switches.

use synapse_engine_core::{Component, StateHasher, Value};

use crate::{advance_um, Inputs, Model};

/// Directional valve driving the cylinder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Valve {
    /// 5/2 monostable: extends while the coil is on, retracts when it is off (also
    /// the behaviour of a spring-return single-acting cylinder).
    Monostable {
        /// Coil signal.
        coil: String,
    },
    /// 5/2 bistable: a pulse on one coil switches and the valve stays there; both or
    /// neither coil on keeps the last position.
    Bistable {
        /// Extend coil.
        extend: String,
        /// Retract coil.
        retract: String,
    },
}

/// A cylinder moving at constant speed per direction; position in micrometres.
#[derive(Debug, Clone, PartialEq)]
pub struct Cylinder {
    /// Valve.
    pub valve: Valve,
    /// Stroke (µm).
    pub stroke_um: i64,
    /// Extend speed (µm/s).
    pub extend_um_s: i64,
    /// Retract speed (µm/s).
    pub retract_um_s: i64,
    /// Reed switches sense the piston within this distance of an end (µm).
    pub reed_band_um: i64,
    /// Output: retracted reed switch.
    pub reed_retracted: String,
    /// Output: extended reed switch.
    pub reed_extended: String,
    /// Output: position in µm (empty: not published).
    pub position_signal: String,
    /// Current position (µm).
    pub pos_um: i64,
    /// Valve spool: true = extend side.
    pub spool_extend: bool,
    rem: i128,
}

impl Cylinder {
    /// A retracted cylinder with a monostable valve.
    pub fn monostable(coil: &str, stroke_um: i64, speed_um_s: i64, name: &str) -> Self {
        Self {
            valve: Valve::Monostable { coil: coil.into() },
            stroke_um,
            extend_um_s: speed_um_s,
            retract_um_s: speed_um_s,
            reed_band_um: 2_000,
            reed_retracted: format!("{name}.retracted"),
            reed_extended: format!("{name}.extended"),
            position_signal: format!("{name}.position_um"),
            pos_um: 0,
            spool_extend: false,
            rem: 0,
        }
    }

    /// The same cylinder with a bistable valve.
    pub fn bistable(mut self, extend: &str, retract: &str) -> Self {
        self.valve = Valve::Bistable {
            extend: extend.into(),
            retract: retract.into(),
        };
        self
    }
}

impl Component for Cylinder {
    const NAME: &'static str = "cylinder";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_i64(self.pos_um);
        h.write_bool(self.spool_extend);
        h.write_bytes(&self.rem.to_le_bytes());
        h.write_i64(self.stroke_um);
    }
}

impl Model for Cylinder {
    type In = (bool, bool);

    fn read(&self, i: &Inputs<'_>) -> (bool, bool) {
        match &self.valve {
            Valve::Monostable { coil } => {
                let on = i.bool(coil);
                (on, !on)
            }
            Valve::Bistable { extend, retract } => (i.bool(extend), i.bool(retract)),
        }
    }

    fn step(&mut self, (ext, ret): (bool, bool), _t: u64, dt: u64) {
        if ext && !ret {
            if !self.spool_extend {
                self.rem = 0;
            }
            self.spool_extend = true;
        } else if ret && !ext {
            if self.spool_extend {
                self.rem = 0;
            }
            self.spool_extend = false;
        }
        let d = if self.spool_extend {
            advance_um(self.extend_um_s, dt, &mut self.rem)
        } else {
            -advance_um(self.retract_um_s, dt, &mut self.rem)
        };
        self.pos_um = (self.pos_um + d).clamp(0, self.stroke_um);
    }

    fn outputs(&self) -> Vec<(String, Value)> {
        let mut out = vec![
            (
                self.reed_retracted.clone(),
                Value::Bool(self.pos_um <= self.reed_band_um),
            ),
            (
                self.reed_extended.clone(),
                Value::Bool(self.pos_um >= self.stroke_um - self.reed_band_um),
            ),
        ];
        if !self.position_signal.is_empty() {
            out.push((self.position_signal.clone(), Value::Int(self.pos_um)));
        }
        out
    }
}

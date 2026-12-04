//! Sensing: ideal ADC, thermal body, transducer, threshold switch, encoder.

use synapse_engine_core::{Component, StateHasher, Value};

use crate::{Inputs, Model};

/// Ideal N-bit ADC: `code = clamp(floor(V 2^N / Vref), 0, 2^N - 1)`.
#[derive(Debug, Clone, PartialEq)]
pub struct Adc {
    /// Input voltage signal (V).
    pub input: String,
    /// Output code signal.
    pub output: String,
    /// Reference voltage (V).
    pub vref: f64,
    /// Resolution in bits (1 to 32).
    pub bits: u32,
    /// Last code.
    pub code: i64,
}

impl Adc {
    /// An ADC reading `input` and writing `output`.
    pub fn new(input: &str, output: &str, vref: f64, bits: u32) -> Self {
        Self {
            input: input.into(),
            output: output.into(),
            vref,
            bits: bits.clamp(1, 32),
            code: 0,
        }
    }

    /// The code for voltage `v`.
    pub fn convert(&self, v: f64) -> i64 {
        let full = 1i64 << self.bits;
        if !(v.is_finite() && self.vref > 0.0) {
            return 0;
        }
        let raw = (v * full as f64 / self.vref).floor();
        if raw <= 0.0 {
            0
        } else if raw >= (full - 1) as f64 {
            full - 1
        } else {
            raw as i64
        }
    }
}

impl Component for Adc {
    const NAME: &'static str = "adc";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_i64(self.code);
    }
}

impl Model for Adc {
    type In = f64;
    fn read(&self, i: &Inputs<'_>) -> f64 {
        i.real(&self.input, 0.0)
    }
    fn step(&mut self, v: f64, _t: u64, _dt: u64) {
        self.code = self.convert(v);
    }
    fn outputs(&self) -> Vec<(String, Value)> {
        vec![(self.output.clone(), Value::Int(self.code))]
    }
}

/// A body heated by a heater with one time constant (M-R12):
/// `T += (T∞ − T)(1 − e^(−dt/τ))`, `T∞ = ambient + rise · u`.
#[derive(Debug, Clone, PartialEq)]
pub struct Thermal {
    /// Input: heater, a bool (on = full power) or a real power 0..1.
    pub heater: String,
    /// Output: temperature (°C).
    pub out: String,
    /// Ambient temperature (°C).
    pub ambient_c: f64,
    /// Rise above ambient at full power (°C).
    pub rise_c: f64,
    /// Time constant (s).
    pub tau_s: f64,
    /// State: temperature (°C).
    pub temp_c: f64,
}

impl Thermal {
    /// A body at `initial_c`; outputs `<name>.temp_c`.
    pub fn new(
        name: &str,
        heater: &str,
        ambient_c: f64,
        rise_c: f64,
        tau_s: f64,
        initial_c: f64,
    ) -> Self {
        Self {
            heater: heater.into(),
            out: format!("{name}.temp_c"),
            ambient_c,
            rise_c,
            tau_s,
            temp_c: initial_c,
        }
    }
}

impl Component for Thermal {
    const NAME: &'static str = "thermal";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_f64(self.temp_c);
    }
}

impl Model for Thermal {
    type In = f64;
    fn read(&self, i: &Inputs<'_>) -> f64 {
        if i.bool(&self.heater) && i.real(&self.heater, 1.0) == 1.0 {
            1.0
        } else {
            i.real(&self.heater, 0.0).clamp(0.0, 1.0)
        }
    }
    fn step(&mut self, u: f64, _t: u64, dt_ns: u64) {
        let target = self.ambient_c + self.rise_c * u;
        let k = 1.0 - (-(dt_ns as f64 * 1e-9) / self.tau_s).exp();
        self.temp_c += (target - self.temp_c) * k;
    }
    fn outputs(&self) -> Vec<(String, Value)> {
        vec![(self.out.clone(), Value::Real(self.temp_c))]
    }
}

/// A linear transducer (M-R13): `out = clamp(gain · in + offset, min, max)`, e.g. a
/// temperature sensor at 10 mV/°C or a light sensor in volts per lux.
#[derive(Debug, Clone, PartialEq)]
pub struct Transducer {
    /// Input signal.
    pub input: String,
    /// Output signal (real).
    pub output: String,
    /// Gain.
    pub gain: f64,
    /// Offset.
    pub offset: f64,
    /// Lowest output.
    pub min: f64,
    /// Highest output.
    pub max: f64,
    /// Last output.
    pub value: f64,
}

impl Transducer {
    /// A transducer reading `input` and writing `output`.
    pub fn new(input: &str, output: &str, gain: f64, offset: f64, min: f64, max: f64) -> Self {
        Self {
            input: input.into(),
            output: output.into(),
            gain,
            offset,
            min,
            max,
            value: 0.0,
        }
    }

    /// The output for input `x`.
    pub fn convert(&self, x: f64) -> f64 {
        let y = self.gain * x + self.offset;
        if !y.is_finite() {
            return self.min;
        }
        y.clamp(self.min, self.max)
    }
}

impl Component for Transducer {
    const NAME: &'static str = "transducer";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_f64(self.value);
    }
}

impl Model for Transducer {
    type In = f64;
    fn read(&self, i: &Inputs<'_>) -> f64 {
        i.real(&self.input, 0.0)
    }
    fn step(&mut self, x: f64, _t: u64, _dt: u64) {
        self.value = self.convert(x);
    }
    fn outputs(&self) -> Vec<(String, Value)> {
        vec![(self.output.clone(), Value::Real(self.value))]
    }
}

/// A switch with hysteresis (M-R14): limit, level or thermostat switch. On at
/// `input ≥ on_above`, off at `input ≤ off_below`, unchanged in between.
#[derive(Debug, Clone, PartialEq)]
pub struct Threshold {
    /// Input signal.
    pub input: String,
    /// Output signal (bool).
    pub output: String,
    /// Switch-on level.
    pub on_above: f64,
    /// Switch-off level.
    pub off_below: f64,
    /// State.
    pub on: bool,
}

impl Threshold {
    /// An open switch.
    pub fn new(input: &str, output: &str, on_above: f64, off_below: f64) -> Self {
        Self {
            input: input.into(),
            output: output.into(),
            on_above,
            off_below,
            on: false,
        }
    }
}

impl Component for Threshold {
    const NAME: &'static str = "threshold";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_bool(self.on);
    }
}

impl Model for Threshold {
    type In = f64;
    fn read(&self, i: &Inputs<'_>) -> f64 {
        i.real(&self.input, 0.0)
    }
    fn step(&mut self, x: f64, _t: u64, _dt: u64) {
        if !self.on && x >= self.on_above {
            self.on = true;
        } else if self.on && x <= self.off_below {
            self.on = false;
        }
    }
    fn outputs(&self) -> Vec<(String, Value)> {
        vec![(self.output.clone(), Value::Bool(self.on))]
    }
}

/// A quadrature encoder on an angle signal in degrees (M-R15):
/// `counts = floor(angle · 4 · ppr / 360)`.
#[derive(Debug, Clone, PartialEq)]
pub struct Encoder {
    /// Input: angle (degrees).
    pub input: String,
    /// Output: counts.
    pub output: String,
    /// Pulses per revolution on each channel.
    pub ppr: u32,
    /// Last count.
    pub counts: i64,
}

impl Encoder {
    /// An encoder reading `input` and writing `output`.
    pub fn new(input: &str, output: &str, ppr: u32) -> Self {
        Self {
            input: input.into(),
            output: output.into(),
            ppr,
            counts: 0,
        }
    }

    /// Counts for an angle in degrees.
    pub fn counts_at(&self, deg: f64) -> i64 {
        let c = (deg * 4.0 * f64::from(self.ppr) / 360.0).floor();
        if c.is_finite() {
            c.clamp(i64::MIN as f64, i64::MAX as f64) as i64
        } else {
            0
        }
    }
}

impl Component for Encoder {
    const NAME: &'static str = "encoder";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_i64(self.counts);
    }
}

impl Model for Encoder {
    type In = f64;
    fn read(&self, i: &Inputs<'_>) -> f64 {
        i.real(&self.input, 0.0)
    }
    fn step(&mut self, deg: f64, _t: u64, _dt: u64) {
        self.counts = self.counts_at(deg);
    }
    fn outputs(&self) -> Vec<(String, Value)> {
        vec![(self.output.clone(), Value::Int(self.counts))]
    }
}

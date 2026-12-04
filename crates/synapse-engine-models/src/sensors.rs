//! Analog sensing: ideal ADC.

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

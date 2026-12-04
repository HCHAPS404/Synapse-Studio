//! wasm-bindgen class `SceneEngine` over [`crate::Session`] (compiled for `wasm32` only).
//!
//! The code that `#[wasm_bindgen]` generates contains `unsafe`, so this module is the one
//! place of the crate where the `unsafe_code` lint is allowed. It has no `unsafe` of its
//! own. Times are JavaScript numbers of nanoseconds (exact up to 2^53).
#![allow(unsafe_code)]

use wasm_bindgen::prelude::wasm_bindgen;

use crate::Session;

/// A loaded scene. `new SceneEngine(sceneJson)` throws the error JSON on failure.
#[wasm_bindgen]
pub struct SceneEngine {
    inner: Session,
}

fn ns(t: f64) -> u64 {
    if t.is_finite() && t > 0.0 {
        t as u64
    } else {
        0
    }
}

#[wasm_bindgen]
impl SceneEngine {
    /// Loads a `.scene.json` text.
    #[wasm_bindgen(constructor)]
    pub fn new(scene_json: &str) -> Result<SceneEngine, String> {
        Session::load(scene_json)
            .map(|inner| SceneEngine { inner })
            .map_err(|e| e.to_json())
    }

    /// Runs `n` steps.
    pub fn step(&mut self, n: f64) -> String {
        self.inner.step(ns(n))
    }

    /// Runs while the simulated time is below `t_ns`.
    #[wasm_bindgen(js_name = runUntil)]
    pub fn run_until(&mut self, t_ns: f64) -> String {
        self.inner.run_until(ns(t_ns))
    }

    /// Schedules an input (`value_json`: a JSON boolean or number).
    pub fn inject(&mut self, t_ns: f64, signal: &str, value_json: &str) -> String {
        self.inner.inject(ns(t_ns), signal, value_json)
    }

    /// Step, time, hash and signals.
    pub fn state(&self) -> String {
        self.inner.state()
    }

    /// Signal changes from index `from`.
    pub fn trace(&self, from: usize) -> String {
        self.inner.trace(from)
    }

    /// Entities with transforms, shapes and colours.
    pub fn entities(&self) -> String {
        self.inner.entities()
    }

    /// Goes back to an earlier step.
    pub fn rewind(&mut self, step: f64) -> String {
        self.inner.rewind(ns(step))
    }

    /// Steps kept as snapshots.
    pub fn snapshots(&self) -> String {
        self.inner.snapshots()
    }

    /// The trace as a replay file.
    pub fn replay(&self, cell: &str) -> String {
        self.inner.replay(cell)
    }
}

/// JSON Schema of `.scene.json`.
#[wasm_bindgen(js_name = sceneSchema)]
pub fn scene_schema() -> String {
    crate::scene_schema_json()
}

//! Machine models for the Synapse Engine (tasks F5 subset and F6): pneumatic
//! cylinders, DC motors, steppers, servos, an ideal ADC, conveyors with contact,
//! stoppers and beam or distance sensors, grippers, a gravity drop, a thermal body,
//! transducers, threshold switches and encoders.
//!
//! Each model is a kernel [`Component`] that implements [`Model`]; one
//! [`ModelSystem<T>`] per model type reads the inputs, advances every instance and
//! writes the outputs. Spec: `.kiro/specs/synapse-engine/f5-f6-models.md`.
//!
//! ```
//! use synapse_engine_core::{Engine, EngineConfig, Value};
//! use synapse_engine_models::{Adc, ModelSystem};
//!
//! let mut eng = Engine::new(EngineConfig::default())?;
//! eng.register_component::<Adc>()?;
//! let w = eng.world_mut()?;
//! let e = w.spawn();
//! w.insert(e, Adc::new("v_in", "code", 5.0, 10));
//! eng.add_system(Box::new(ModelSystem::<Adc>::new()))?;
//! eng.inject(0, "v_in", Value::Real(2.5))?;
//! eng.run_steps(2)?;
//! assert_eq!(eng.signal("code"), Some(Value::Int(512)));
//! # Ok::<(), synapse_engine_core::EngineError>(())
//! ```

#![forbid(unsafe_code)]

use std::marker::PhantomData;

use synapse_engine_core::{Component, Entity, StepCtx, System, Value};

mod conveyor;
mod drives;
mod physics;
mod pneumatic;
mod sensors;

pub use conveyor::{BeamSensor, Conveyor, Gripper, Item, Stopper};
pub use drives::{DcMotor, Servo, Stepper};
pub use physics::{GravityDrop, G_UM_S2};
pub use pneumatic::{Cylinder, Valve};
pub use sensors::{Adc, Encoder, Thermal, Threshold, Transducer};

/// Signal values read at the start of a step.
pub struct Inputs<'a> {
    ctx: &'a StepCtx<'a>,
}

impl Inputs<'_> {
    /// A boolean input; an integer or real is true when non-zero; absent is false.
    pub fn bool(&self, name: &str) -> bool {
        match self.ctx.read(name) {
            Some(Value::Bool(b)) => b,
            Some(Value::Int(i)) => i != 0,
            Some(Value::Real(r)) => r != 0.0,
            None => false,
        }
    }

    /// A real input; an integer is converted; absent or boolean is `default`.
    pub fn real(&self, name: &str, default: f64) -> f64 {
        match self.ctx.read(name) {
            Some(Value::Real(r)) => r,
            Some(Value::Int(i)) => i as f64,
            _ => default,
        }
    }
}

/// A model advanced once per step.
pub trait Model: Component {
    /// What the model needs from the bus.
    type In;
    /// Reads the inputs at the start of the step.
    fn read(&self, inputs: &Inputs<'_>) -> Self::In;
    /// Advances the model by `dt_ns` at time `t_ns` (start of the step).
    fn step(&mut self, input: Self::In, t_ns: u64, dt_ns: u64);
    /// Output signals after the step.
    fn outputs(&self) -> Vec<(String, Value)>;
}

/// Runs every component of type `T` once per step (stateless, so snapshots cover it).
pub struct ModelSystem<T> {
    _t: PhantomData<fn() -> T>,
}

impl<T> Default for ModelSystem<T> {
    fn default() -> Self {
        Self { _t: PhantomData }
    }
}

impl<T> ModelSystem<T> {
    /// A system for model type `T`.
    pub fn new() -> Self {
        Self::default()
    }
}

impl<T: Model> System for ModelSystem<T> {
    fn name(&self) -> &str {
        T::NAME
    }

    fn run(&self, ctx: &mut StepCtx<'_>) {
        let (t, dt) = (ctx.t_ns(), ctx.dt_ns());
        let inputs: Vec<(Entity, T::In)> = {
            let shared: &StepCtx<'_> = ctx;
            let reader = Inputs { ctx: shared };
            shared
                .world()
                .iter::<T>()
                .map(|(e, m)| (e, m.read(&reader)))
                .collect()
        };
        let mut outs = Vec::new();
        for (e, input) in inputs {
            if let Some(m) = ctx.world_mut().get_mut::<T>(e) {
                m.step(input, t, dt);
                outs.extend(m.outputs());
            }
        }
        for (name, v) in outs {
            // A type clash is recorded by the kernel and returned by `Engine::step`.
            let _ = ctx.write(&name, v);
        }
    }
}

/// Exact integer integration: advances `speed_um_s` over `dt_ns`, carrying the
/// remainder so no micrometre is lost over many steps.
pub(crate) fn advance_um(speed_um_s: i64, dt_ns: u64, rem: &mut i128) -> i64 {
    let total = i128::from(speed_um_s) * i128::from(dt_ns) + *rem;
    let d = total.div_euclid(1_000_000_000);
    *rem = total.rem_euclid(1_000_000_000);
    i64::try_from(d).unwrap_or(if d < 0 { i64::MIN } else { i64::MAX })
}

#[cfg(test)]
mod tests {
    use super::advance_um;

    #[test]
    fn integration_carries_the_remainder() {
        let mut rem = 0;
        let total: i64 = (0..3).map(|_| advance_um(1, 333_333_334, &mut rem)).sum();
        assert_eq!(total, 1); // 1 µm/s for 1.000000002 s
    }
}

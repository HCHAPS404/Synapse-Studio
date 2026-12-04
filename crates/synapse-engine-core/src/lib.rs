//! Deterministic fixed-step kernel of the Synapse Engine (task F1).
//!
//! The kernel owns simulated time, the world of entities and components, the signal
//! bus, virtual devices and the history used for rewind. It has no rendering, physics
//! or I/O: those plug in as [`System`]s and [`VirtualDevice`]s. The same code runs
//! natively and in `wasm32-unknown-unknown`.
//!
//! Spec: `.kiro/specs/synapse-engine/`. Errors: `docs/errors/engine.md` (`NE12xx`).
//!
//! ```
//! use synapse_engine_core::{Engine, EngineConfig, StepCtx, System, Value};
//!
//! struct Echo;
//! impl System for Echo {
//!     fn name(&self) -> &str { "echo" }
//!     fn run(&self, ctx: &mut StepCtx<'_>) {
//!         if let Some(v) = ctx.read("in") {
//!             let _ = ctx.write("out", v);
//!         }
//!     }
//! }
//!
//! let mut eng = Engine::new(EngineConfig::default())?;
//! eng.add_system(Box::new(Echo))?;
//! eng.inject(0, "in", Value::Int(3))?;
//! eng.run_steps(2)?;
//! assert_eq!(eng.signal("out"), Some(Value::Int(3)));
//! # Ok::<(), synapse_engine_core::EngineError>(())
//! ```

#![forbid(unsafe_code)]

mod device;
mod engine;
mod error;
mod hash;
mod rng;
mod signal;
mod world;

pub use device::{DeviceMap, VirtualDevice};
pub use engine::{Engine, EngineConfig, StepCtx, System};
pub use error::EngineError;
pub use hash::StateHasher;
pub use rng::Rng;
pub use signal::{SignalChange, Value, ValueKind};
pub use world::{Component, Entity, World};

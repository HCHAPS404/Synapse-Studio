//! Synapse Engine scenes and API (task F2): the `.scene.json` format, the device
//! registry and the JSON API of the digital twin, exported to WebAssembly.
//!
//! The kernel is `synapse-engine-core` (F1). Spec: `.kiro/specs/synapse-engine/` and
//! `spec/engine/api.md`. Schema: `spec/schemas/scene.schema.json`.

pub mod api;
pub mod components;
pub mod devices;
mod models;
pub mod scene;
#[cfg(target_arch = "wasm32")]
mod wasm;

pub use api::{ApiError, Session};
pub use devices::{Blinker, DeviceFactory, DeviceRegistry};
pub use scene::{scene_schema_json, Scene};

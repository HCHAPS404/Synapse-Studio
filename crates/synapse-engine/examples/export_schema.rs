//! Regenerates `spec/schemas/scene.schema.json`.
//!
//! Run: `cargo run -p synapse-engine --example export_schema`
#![allow(clippy::unwrap_used, clippy::expect_used, missing_docs)]

use std::path::Path;

fn main() {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../spec/schemas/scene.schema.json");
    std::fs::write(&path, synapse_engine::scene_schema_json()).unwrap();
    println!("wrote {}", path.display());
}

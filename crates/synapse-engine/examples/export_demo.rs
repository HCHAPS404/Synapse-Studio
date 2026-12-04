//! Writes the demo cell of the Android remote: the bottling scene run for 20 s by the
//! engine, as a replay file (same format as `synapse-protocol`), into the app's assets.
//!
//! Run: `cargo run -p synapse-engine --example export_demo`
#![allow(clippy::unwrap_used, clippy::expect_used, missing_docs)]

use std::path::Path;

fn main() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let scene = std::fs::read_to_string(root.join("scenes/bottling.scene.json")).unwrap();
    let mut s = synapse_engine::Session::load(&scene).unwrap_or_else(|e| panic!("{}", e.message));
    s.run_until(20_000_000_000);
    let out: serde_json::Value = serde_json::from_str(&s.replay("bottling")).unwrap();
    assert_eq!(out["ok"], true);
    let dir = root.join("apps/mobile/androidApp/src/main/assets/demo");
    std::fs::create_dir_all(&dir).unwrap();
    // Positions change every 1 ms step; a phone needs one sample per 100 ms.
    let mut replay = out["replay"].clone();
    if let Some(events) = replay["events"].as_array_mut() {
        events.retain(|e| {
            let name = e["name"].as_str().unwrap_or("");
            let t = e["t_ns"].as_i64().unwrap_or(0);
            !name.ends_with("position_um") || t % 100_000_000 == 0
        });
    }
    let text = serde_json::to_string(&replay).unwrap();
    std::fs::write(dir.join("bottling.replay.json"), format!("{text}\n")).unwrap();
    println!(
        "wrote {} ({} events)",
        dir.display(),
        replay["events"].as_array().map_or(0, Vec::len)
    );
}

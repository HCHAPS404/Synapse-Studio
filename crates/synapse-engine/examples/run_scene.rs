//! Runs a scene natively and prints its state, for comparison with the WASM build.
//!
//! Run: `cargo run -p synapse-engine --example run_scene -- scenes/bottling.scene.json 6000`
//! (the second argument is the end time in milliseconds).
#![allow(clippy::unwrap_used, clippy::expect_used, missing_docs)]

fn main() {
    let mut args = std::env::args().skip(1);
    let path = args
        .next()
        .expect("usage: run_scene <file.scene.json> [end_ms]");
    let end_ms: u64 = args.next().map_or(1_000, |s| s.parse().expect("end_ms"));
    let text = std::fs::read_to_string(&path).unwrap();
    let mut s = synapse_engine::Session::load(&text).unwrap_or_else(|e| panic!("{}", e.message));
    println!("{}", s.run_until(end_ms * 1_000_000));
    println!("{}", s.state());
}

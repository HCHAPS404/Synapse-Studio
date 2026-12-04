//! F2 tests: `.scene.json` loading (S-R1 to S-R3), the JSON API (S-R4) and determinism
//! through the API (S-R5). Spec: `.kiro/specs/synapse-engine/f2-scene-api.md`.

#![allow(clippy::unwrap_used, clippy::expect_used, missing_docs)]

use std::path::Path;

use proptest::prelude::*;
use serde_json::Value as Json;
use synapse_engine::{scene_schema_json, Session};

const MS: u64 = 1_000_000;

fn root() -> &'static Path {
    Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../.."))
}

fn blink() -> String {
    std::fs::read_to_string(root().join("scenes/blink.scene.json")).unwrap()
}

fn j(s: &str) -> Json {
    serde_json::from_str(s).unwrap()
}

fn load_err(scene: &str) -> Json {
    j(&Session::load(scene).err().expect("should fail").to_json())
}

#[test]
fn committed_schema_matches_the_types() {
    let committed = std::fs::read_to_string(root().join("spec/schemas/scene.schema.json"))
        .expect("missing; run `cargo run -p synapse-engine --example export_schema`");
    assert_eq!(
        committed.replace("\r\n", "\n"),
        scene_schema_json(),
        "scene.schema.json differs from the Rust types; run the export_schema example"
    );
}

#[test]
fn every_committed_scene_loads() {
    let mut n = 0;
    for entry in std::fs::read_dir(root().join("scenes")).unwrap() {
        let p = entry.unwrap().path();
        if p.to_string_lossy().ends_with(".scene.json") {
            let text = std::fs::read_to_string(&p).unwrap();
            assert!(Session::load(&text).is_ok(), "{}", p.display());
            n += 1;
        }
    }
    assert!(n >= 1);
}

#[test]
fn the_blink_scene_toggles_every_500_ms_until_disabled() {
    let mut s = Session::load(&blink()).unwrap();
    assert_eq!(j(&s.run_until(3_000 * MS))["ok"], true);
    let trace = j(&s.trace(0));
    let lamp: Vec<(u64, bool)> = trace["changes"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|c| c["name"] == "lamp")
        .map(|c| (c["t_ns"].as_u64().unwrap(), c["value"].as_bool().unwrap()))
        .collect();
    // Initial false at 0, on at 500 ms, off at 1000, on at 1500, off at 2000; enable
    // goes false at 2 s, so the toggles of 2500 and 3000 ms never happen.
    assert_eq!(
        lamp,
        vec![
            (0, false),
            (500 * MS, true),
            (1_000 * MS, false),
            (1_500 * MS, true),
            (2_000 * MS, false)
        ]
    );
}

#[test]
fn entities_report_indicator_colours() {
    let mut s = Session::load(&blink()).unwrap();
    s.run_until(600 * MS);
    let e = j(&s.entities());
    let lamp = e["entities"]
        .as_array()
        .unwrap()
        .iter()
        .find(|x| x["id"] == "lamp")
        .unwrap()
        .clone();
    assert_eq!(lamp["color"], "#ffd23f");
    assert_eq!(lamp["shape"]["type"], "sphere");
    s.run_until(1_100 * MS);
    let e = j(&s.entities());
    assert_eq!(e["entities"][1]["color"], "#444444");
    assert_eq!(e["entities"][0]["name"], "MCU board");
}

#[test]
fn state_trace_inject_rewind_snapshots_and_replay() {
    let mut s = Session::load(&blink()).unwrap();
    s.step(250);
    let st = j(&s.state());
    assert_eq!(st["step"], 250);
    assert_eq!(st["t_ns"], 250 * MS);
    assert_eq!(st["hash"].as_str().unwrap().len(), 16);
    assert_eq!(st["signals"]["enable"], true);

    let t = j(&s.trace(0));
    let next = t["next"].as_u64().unwrap() as usize;
    assert_eq!(j(&s.trace(next))["changes"].as_array().unwrap().len(), 0);

    assert_eq!(j(&s.inject(300 * MS, "enable", "false"))["ok"], true);
    s.step(100);
    assert_eq!(j(&s.state())["signals"]["enable"], false);

    let hash = j(&s.state())["hash"].clone();
    assert_eq!(
        j(&s.snapshots())["steps"],
        serde_json::json!([0, 100, 200, 300])
    );
    assert_eq!(j(&s.rewind(120))["step"], 120);
    s.step(230);
    assert_eq!(j(&s.state())["hash"], hash);

    let r = j(&s.replay(""));
    assert_eq!(r["replay"]["header"]["cell"], "blink");
    assert!(!r["replay"]["events"].as_array().unwrap().is_empty());
}

#[test]
fn api_errors_carry_codes() {
    let mut s = Session::load(&blink()).unwrap();
    let e = j(&s.inject(0, "enable", "7"));
    assert_eq!(e["ok"], false);
    assert_eq!(e["error"]["code"], "NE1202");
    assert_eq!(
        j(&s.inject(0, "enable", "\"x\""))["error"]["code"],
        "NE1205"
    );
    assert_eq!(j(&s.rewind(5))["error"]["code"], "NE1203");
}

#[test]
fn invalid_scenes_are_ne1205() {
    let base =
        |extra: &str| format!(r#"{{"format": "synapse-scene", "version": 1, "name": "x"{extra}}}"#);
    let cases = [
        (
            r#"{"format": "other", "version": 1, "name": "x"}"#.to_string(),
            "format",
        ),
        (
            r#"{"format": "synapse-scene", "version": 2, "name": "x"}"#.to_string(),
            "version",
        ),
        (base(r#", "colour": 1"#), "unknown field"),
        (
            base(r#", "signals": [{"name": "a", "kind": "bool"}, {"name": "a", "kind": "int"}]"#),
            "twice",
        ),
        (
            base(r#", "signals": [{"name": "a", "kind": "bool", "initial": 3}]"#),
            "initial value",
        ),
        (
            base(r#", "entities": [{"id": "e"}, {"id": "e"}]"#),
            "used twice",
        ),
        (
            base(r#", "devices": [{"id": "d", "kind": "robot9000"}]"#),
            "unknown kind",
        ),
        (
            base(r#", "devices": [{"id": "d", "kind": "blinker"}]"#),
            "half_period_ns",
        ),
        (
            base(r#", "inputs": [{"t_ns": 0, "signal": "nope", "value": true}]"#),
            "not a declared signal",
        ),
        (base(r#", "engine": {"dt_ns": 0}"#), "NE1201"),
        ("not json".to_string(), "NE1205"),
    ];
    for (scene, needle) in cases {
        let e = load_err(&scene);
        let msg = e["error"]["message"].as_str().unwrap();
        assert!(msg.contains(needle), "{scene}\n→ {msg}");
        let code = e["error"]["code"].as_str().unwrap();
        assert!(code == "NE1205" || code == "NE1201", "{code}");
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(48))]

    /// S-R4: the loader never panics, whatever the text.
    #[test]
    fn loading_never_panics(text in ".{0,200}") {
        let _ = Session::load(&text);
    }

    /// S-R5: same scene and calls give the same hash; rewind through the API too.
    #[test]
    fn api_is_deterministic(steps in 1u64..800, at in 0u64..800, k in 0.0f64..=1.0) {
        let run = || {
            let mut s = Session::load(&blink()).unwrap();
            s.inject(at * MS, "enable", "true");
            s.step(steps);
            s
        };
        let a = run();
        let mut b = run();
        let ha = j(&a.state())["hash"].clone();
        prop_assert_eq!(&ha, &j(&b.state())["hash"]);
        let target = (steps as f64 * k) as u64;
        prop_assert_eq!(&j(&b.rewind(target))["ok"], &Json::Bool(true));
        b.step(steps - target);
        prop_assert_eq!(&ha, &j(&b.state())["hash"]);
    }
}

fn bottling() -> String {
    std::fs::read_to_string(root().join("scenes/bottling.scene.json")).unwrap()
}

fn first(s: &Session, name: &str, value: Json) -> Option<u64> {
    first_after(s, name, value, 1)
}

/// First change of `name` to `value` at or after `after_ns` (skips the initial values
/// that declared signals get at t = 0).
fn first_after(s: &Session, name: &str, value: Json, after_ns: u64) -> Option<u64> {
    j(&s.trace(0))["changes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| (c["t_ns"].as_u64().unwrap(), c))
        .find(|(t, c)| *t >= after_ns && c["name"] == name && c["value"] == value)
        .map(|(t, _)| t)
}

/// F8 route A, first bottle, hand-computed. The controller turns the belt on in step 0
/// (visible at 1 ms); from step 1 the belt moves 200 µm per step, so bottle A (centre
/// 500 mm, radius 30 mm) is at 500000 + 200 n µm after step n. The beam at 600 mm sees
/// it at 570000 µm (n = 350, visible at 351 ms); the controller stops the belt in step
/// 351 (visible at 352 ms) while the belt still moves in step 351: 570200 µm.
#[test]
fn f8_bottle_a_stops_at_the_station_on_the_hand_computed_step() {
    let mut s = Session::load(&bottling()).unwrap();
    s.run_until(500 * MS);
    assert_eq!(first(&s, "conveyor", Json::Bool(true)), Some(MS));
    assert_eq!(first(&s, "at_station", Json::Bool(true)), Some(351 * MS));
    assert_eq!(first(&s, "conveyor", Json::Bool(false)), Some(352 * MS));
    assert_eq!(first(&s, "fill", Json::Bool(true)), Some(352 * MS));
    let st = j(&s.state());
    assert_eq!(st["signals"]["bottle_a.position_um"], 570_200);
    // The entity follows the signal: x = -0.6 + 0.5702 m.
    let e = j(&s.entities());
    let a = e["entities"]
        .as_array()
        .unwrap()
        .iter()
        .find(|x| x["id"] == "bottle_a")
        .unwrap()
        .clone();
    assert!((a["position"][0].as_f64().unwrap() - (-0.6 + 0.5702)).abs() < 1e-12);
    // Fill lasts 800 ms (from 352 ms), then the capper coil goes on.
    s.run_until(1_300 * MS);
    assert_eq!(first(&s, "fill", Json::Bool(false)), Some(1_152 * MS));
    assert_eq!(first(&s, "cap", Json::Bool(true)), Some(1_152 * MS));
}

#[test]
fn f8_three_bottles_are_filled_capped_and_counted() {
    let mut s = Session::load(&bottling()).unwrap();
    s.run_until(12_000 * MS);
    let st = j(&s.state());
    assert_eq!(st["signals"]["bottles_done"], 3, "{st}");
    // Every bottle went past the station and the capper is back up.
    for b in ["bottle_a", "bottle_b", "bottle_c"] {
        assert!(
            st["signals"][format!("{b}.position_um")].as_i64().unwrap() > 630_000,
            "{b}"
        );
    }
    assert_eq!(st["signals"]["capper.retracted"], true);
    // Three fills, three cap strokes.
    let changes = j(&s.trace(0))["changes"].as_array().unwrap().clone();
    let count = |n: &str| {
        changes
            .iter()
            .filter(|c| c["name"] == n && c["value"] == true)
            .count()
    };
    assert_eq!(count("fill"), 3);
    assert_eq!(count("capper.extended"), 3);
}

#[test]
fn f8_bottling_is_deterministic_and_rewinds() {
    let mut a = Session::load(&bottling()).unwrap();
    let mut b = Session::load(&bottling()).unwrap();
    a.run_until(6_000 * MS);
    b.run_until(6_000 * MS);
    let h = j(&a.state())["hash"].clone();
    assert_eq!(h, j(&b.state())["hash"]);
    assert_eq!(j(&b.rewind(2_345))["ok"], true);
    b.run_until(6_000 * MS);
    assert_eq!(j(&b.state())["hash"], h);
}

#[test]
fn invalid_models_are_ne1205() {
    let base = |m: &str| {
        format!(r#"{{"format": "synapse-scene", "version": 1, "name": "x", "models": [{m}]}}"#)
    };
    let cases = [
        (
            base(r#"{"type": "cylinder", "name": "c", "stroke_um": 1, "speed_um_s": 1}"#),
            "needs `coil`",
        ),
        (
            base(
                r#"{"type": "cylinder", "name": "c", "coil": "y", "stroke_um": 0, "speed_um_s": 1}"#,
            ),
            "stroke_um",
        ),
        (
            base(
                r#"{"type": "conveyor", "motor": "m", "speed_um_s": 1, "length_um": 100, "items": [{"name": "i", "pos_um": 500, "radius_um": 1}]}"#,
            ),
            "lie on the belt",
        ),
        (
            base(r#"{"type": "rocket", "name": "r"}"#),
            "unknown variant",
        ),
        (
            format!(
                r#"{{"format": "synapse-scene", "version": 1, "name": "x", "models": [{0}, {0}]}}"#,
                r#"{"type": "servo", "name": "s", "command": "c", "min_deg": 0, "max_deg": 90, "slew_deg_s": 60}"#
            ),
            "declared twice",
        ),
    ];
    for (scene, needle) in cases {
        let e = load_err(&scene);
        assert_eq!(e["error"]["code"], "NE1205");
        let msg = e["error"]["message"].as_str().unwrap();
        assert!(msg.contains(needle), "{scene}\n→ {msg}");
    }
}

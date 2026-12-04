//! Kernel tests: requirements K-R1 to K-R10 and properties ENG-1 to ENG-3
//! (`.kiro/specs/synapse-engine/requirements.md`).

#![allow(clippy::unwrap_used, clippy::expect_used, missing_docs)]

use proptest::prelude::*;
use synapse_engine_core::{
    Component, DeviceMap, Engine, EngineConfig, SignalChange, StateHasher, StepCtx, System, Value,
    VirtualDevice, World,
};

const MS: u64 = 1_000_000;

// ---------------------------------------------------------------- test fixtures

#[derive(Clone, Debug, PartialEq)]
struct Body {
    pos: f64,
    vel: f64,
}

impl Component for Body {
    const NAME: &'static str = "body";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_f64(self.pos);
        h.write_f64(self.vel);
    }
}

#[derive(Clone, Debug, PartialEq)]
struct Tag(u32);

impl Component for Tag {
    const NAME: &'static str = "tag";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_u32(self.0);
    }
}

/// Integrates every body under the `force` signal and publishes the first position.
struct Integrator;

impl System for Integrator {
    fn name(&self) -> &str {
        "integrator"
    }
    fn run(&self, ctx: &mut StepCtx<'_>) {
        let f = match ctx.read("force") {
            Some(Value::Real(f)) => f,
            _ => 0.0,
        };
        let dt = ctx.dt_ns() as f64 * 1e-9;
        let mut first = None;
        for (_, b) in ctx.world_mut().iter_mut::<Body>() {
            b.vel += f * dt;
            b.pos += b.vel * dt;
            first.get_or_insert(b.pos);
        }
        if let Some(p) = first {
            ctx.write("pos", Value::Real(p)).unwrap();
        }
    }
}

/// Writes a random integer every step.
struct Noise;

impl System for Noise {
    fn name(&self) -> &str {
        "noise"
    }
    fn run(&self, ctx: &mut StepCtx<'_>) {
        let n = ctx.rng().below(1000) as i64;
        ctx.write("noise", Value::Int(n)).unwrap();
    }
}

/// `out = f(in_signal)`: reads one signal, writes another.
struct Map {
    name: &'static str,
    input: &'static str,
    output: &'static str,
    k: i64,
}

impl System for Map {
    fn name(&self) -> &str {
        self.name
    }
    fn run(&self, ctx: &mut StepCtx<'_>) {
        let x = match ctx.read(self.input) {
            Some(Value::Int(x)) => x,
            _ => 0,
        };
        ctx.write(
            self.output,
            Value::Int(x.wrapping_mul(self.k).wrapping_add(1)),
        )
        .unwrap();
    }
}

/// Toggles `led` every `half_ns`; counts rising edges on input `btn`.
#[derive(Clone)]
struct Blinker {
    id: String,
    half_ns: u64,
    level: bool,
    btn: bool,
    presses: i64,
    pending: Vec<(String, Value)>,
}

impl Blinker {
    fn new(id: &str, half_ns: u64) -> Self {
        Self {
            id: id.into(),
            half_ns,
            level: false,
            btn: false,
            presses: 0,
            pending: Vec::new(),
        }
    }
}

impl VirtualDevice for Blinker {
    fn id(&self) -> &str {
        &self.id
    }
    fn step_to(&mut self, t_ns: u64) {
        let level = (t_ns / self.half_ns) % 2 == 1;
        if level != self.level {
            self.level = level;
            self.pending.push(("led".into(), Value::Bool(level)));
        }
    }
    fn set_input(&mut self, port: &str, value: Value) {
        if port == "btn" {
            let v = value == Value::Bool(true);
            if v && !self.btn {
                self.presses += 1;
                self.pending
                    .push(("presses".into(), Value::Int(self.presses)));
            }
            self.btn = v;
        }
    }
    fn drain_outputs(&mut self) -> Vec<(String, Value)> {
        std::mem::take(&mut self.pending)
    }
    fn boxed_clone(&self) -> Option<Box<dyn VirtualDevice>> {
        Some(Box::new(self.clone()))
    }
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_bool(self.level);
        h.write_bool(self.btn);
        h.write_i64(self.presses);
    }
}

/// A device without copies.
struct Opaque;

impl VirtualDevice for Opaque {
    fn id(&self) -> &str {
        "opaque"
    }
    fn step_to(&mut self, _t_ns: u64) {}
    fn set_input(&mut self, _port: &str, _value: Value) {}
    fn drain_outputs(&mut self) -> Vec<(String, Value)> {
        Vec::new()
    }
}

#[derive(Debug, Clone)]
struct Scenario {
    seed: u64,
    dt_ms: u64,
    steps: u64,
    forces: Vec<(u64, f64)>,
    presses: Vec<u64>,
}

fn scenario() -> impl Strategy<Value = Scenario> {
    (
        any::<u64>(),
        1u64..=5,
        1u64..=400,
        prop::collection::vec((0u64..2000, -10.0f64..10.0), 0..8),
        prop::collection::vec(0u64..2000, 0..6),
    )
        .prop_map(|(seed, dt_ms, steps, forces, presses)| Scenario {
            seed,
            dt_ms,
            steps,
            forces,
            presses,
        })
}

fn build(s: &Scenario) -> Engine {
    let mut eng = Engine::new(EngineConfig {
        dt_ns: s.dt_ms * MS,
        seed: s.seed,
        snapshot_every: 10,
        snapshot_capacity: 100,
    })
    .unwrap();
    eng.register_component::<Body>().unwrap();
    let w = eng.world_mut().unwrap();
    for i in 0..3 {
        let e = w.spawn();
        w.insert(
            e,
            Body {
                pos: f64::from(i),
                vel: 0.0,
            },
        );
    }
    eng.add_system(Box::new(Integrator)).unwrap();
    eng.add_system(Box::new(Noise)).unwrap();
    eng.add_device(
        Box::new(Blinker::new("uno", 7 * MS)),
        DeviceMap::new()
            .input("button", "btn")
            .output("led", "lamp"),
    )
    .unwrap();
    for &(t, f) in &s.forces {
        eng.inject(t * MS, "force", Value::Real(f)).unwrap();
    }
    for (i, &t) in s.presses.iter().enumerate() {
        eng.inject(t * MS, "button", Value::Bool(i % 2 == 0))
            .unwrap();
    }
    eng
}

fn same_trace(a: &[SignalChange], b: &[SignalChange]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(x, y)| x.same_bits(y))
}

// ---------------------------------------------------------------- unit tests

#[test]
fn zero_settings_are_ne1201() {
    for cfg in [
        EngineConfig {
            dt_ns: 0,
            ..Default::default()
        },
        EngineConfig {
            snapshot_every: 0,
            ..Default::default()
        },
        EngineConfig {
            snapshot_capacity: 0,
            ..Default::default()
        },
    ] {
        assert_eq!(Engine::new(cfg).err().unwrap().code(), "NE1201");
    }
}

#[test]
fn setup_after_the_first_step_is_ne1201() {
    let mut eng = Engine::new(EngineConfig::default()).unwrap();
    eng.step().unwrap();
    assert_eq!(
        eng.add_system(Box::new(Noise)).unwrap_err().code(),
        "NE1201"
    );
    assert_eq!(eng.world_mut().err().unwrap().code(), "NE1201");
}

#[test]
fn duplicate_names_are_ne1201() {
    #[derive(Clone)]
    struct Other;
    impl Component for Other {
        const NAME: &'static str = "body";
        fn hash_into(&self, _h: &mut StateHasher) {}
    }
    let mut w = World::new();
    w.register::<Body>().unwrap();
    w.register::<Body>().unwrap();
    assert_eq!(w.register::<Other>().unwrap_err().code(), "NE1201");

    let mut eng = Engine::new(EngineConfig::default()).unwrap();
    eng.add_device(Box::new(Blinker::new("a", MS)), DeviceMap::new())
        .unwrap();
    let err = eng
        .add_device(Box::new(Blinker::new("a", MS)), DeviceMap::new())
        .unwrap_err();
    assert_eq!(err.code(), "NE1201");
}

#[test]
fn signal_type_change_is_ne1202() {
    let mut eng = Engine::new(EngineConfig::default()).unwrap();
    eng.inject(0, "x", Value::Int(1)).unwrap();
    eng.step().unwrap();
    assert_eq!(
        eng.inject(0, "x", Value::Bool(true)).unwrap_err().code(),
        "NE1202"
    );

    struct Bad;
    impl System for Bad {
        fn name(&self) -> &str {
            "bad"
        }
        fn run(&self, ctx: &mut StepCtx<'_>) {
            let _ = ctx.write("y", Value::Int(1));
            let _ = ctx.write("y", Value::Real(1.0));
        }
    }
    let mut eng = Engine::new(EngineConfig::default()).unwrap();
    eng.add_system(Box::new(Bad)).unwrap();
    let err = eng.step().unwrap_err();
    assert_eq!(err.code(), "NE1202");
    assert!(err.to_string().contains("`y`"), "{err}");
    // The step still completed with the valid write.
    assert_eq!(eng.current_step(), 1);
    assert_eq!(eng.signal("y"), Some(Value::Int(1)));
}

#[test]
fn rewind_outside_history_is_ne1203() {
    let mut eng = Engine::new(EngineConfig {
        snapshot_every: 10,
        snapshot_capacity: 2,
        ..Default::default()
    })
    .unwrap();
    assert_eq!(eng.rewind_to(0).unwrap_err().code(), "NE1203");
    eng.run_steps(35).unwrap();
    assert_eq!(eng.snapshot_steps(), vec![20, 30]);
    assert_eq!(eng.rewind_to(36).unwrap_err().code(), "NE1203");
    let err = eng.rewind_to(5).unwrap_err();
    assert_eq!(err.code(), "NE1203");
    assert!(err.to_string().contains("oldest snapshot"), "{err}");
    eng.rewind_to(25).unwrap();
    assert_eq!(eng.current_step(), 25);
}

#[test]
fn rewind_with_an_opaque_device_is_ne1204() {
    let mut eng = Engine::new(EngineConfig::default()).unwrap();
    eng.add_device(Box::new(Opaque), DeviceMap::new()).unwrap();
    eng.run_steps(10).unwrap();
    let err = eng.rewind_to(3).unwrap_err();
    assert_eq!(err.code(), "NE1204");
    assert!(err.to_string().contains("opaque"), "{err}");
}

#[test]
fn an_input_inside_a_step_applies_at_the_next_boundary() {
    let mut eng = Engine::new(EngineConfig {
        dt_ns: 10,
        ..Default::default()
    })
    .unwrap();
    eng.add_system(Box::new(Map {
        name: "copy",
        input: "in",
        output: "out",
        k: 1,
    }))
    .unwrap();
    eng.inject(15, "in", Value::Int(4)).unwrap();
    eng.run_steps(1).unwrap();
    assert_eq!(eng.signal("in"), None);
    eng.run_steps(1).unwrap(); // the step starting at 10 does not see it
    assert_eq!(eng.signal("in"), None);
    eng.run_steps(1).unwrap(); // the step starting at 20 does
    assert_eq!(eng.signal("in"), Some(Value::Int(4)));
    assert_eq!(eng.signal("out"), Some(Value::Int(5)));
    let first_in = eng.trace().iter().find(|c| c.name == "in").unwrap();
    assert_eq!(first_in.t_ns, 20);
    // The output of the step [20, 30) is committed at its end.
    let out5 = eng
        .trace()
        .iter()
        .find(|c| c.name == "out" && c.value == Value::Int(5))
        .unwrap();
    assert_eq!(out5.t_ns, 30);
}

#[test]
fn the_journal_lists_inputs_in_time_order() {
    let mut eng = Engine::new(EngineConfig::default()).unwrap();
    eng.inject(30, "a", Value::Int(3)).unwrap();
    eng.inject(10, "a", Value::Int(1)).unwrap();
    eng.inject(10, "b", Value::Int(2)).unwrap();
    let got: Vec<_> = eng.inputs().map(|(t, n, _)| (t, n.to_string())).collect();
    assert_eq!(
        got,
        vec![(10, "a".into()), (10, "b".into()), (30, "a".into())]
    );
}

#[test]
fn the_blinker_toggles_its_led_on_the_bus() {
    let mut eng = Engine::new(EngineConfig::default()).unwrap();
    eng.add_device(
        Box::new(Blinker::new("uno", 500 * MS)),
        DeviceMap::new().output("led", "lamp"),
    )
    .unwrap();
    eng.run_until(3_000 * MS).unwrap();
    let toggles: Vec<_> = eng.trace().iter().filter(|c| c.name == "lamp").collect();
    assert_eq!(toggles.len(), 6);
    for (i, c) in toggles.iter().enumerate() {
        assert_eq!(c.t_ns, (i as u64 + 1) * 500 * MS);
        assert_eq!(c.value, Value::Bool(i % 2 == 0));
    }
}

#[test]
fn unmapped_outputs_are_named_after_the_device() {
    let mut eng = Engine::new(EngineConfig::default()).unwrap();
    eng.add_device(Box::new(Blinker::new("uno", MS)), DeviceMap::new())
        .unwrap();
    eng.run_steps(1).unwrap();
    assert_eq!(eng.signal("uno.led"), Some(Value::Bool(true)));
}

#[test]
fn devices_see_input_edges() {
    let mut eng = Engine::new(EngineConfig::default()).unwrap();
    eng.add_device(
        Box::new(Blinker::new("uno", 1_000 * MS)),
        DeviceMap::new().input("button", "btn"),
    )
    .unwrap();
    for (t, v) in [(1, true), (2, true), (3, false), (4, true)] {
        eng.inject(t * MS, "button", Value::Bool(v)).unwrap();
    }
    eng.run_steps(10).unwrap();
    assert_eq!(eng.signal("uno.presses"), Some(Value::Int(2)));
}

// ---------------------------------------------------------------- properties

proptest! {
    #![proptest_config(ProptestConfig::with_cases(64))]

    /// K-R1: after N steps the time is N * dt.
    #[test]
    fn time_is_steps_times_dt(dt in 1u64..1_000_000_000, n in 0u64..500) {
        let mut eng = Engine::new(EngineConfig { dt_ns: dt, ..Default::default() }).unwrap();
        eng.run_steps(n).unwrap();
        prop_assert_eq!(eng.current_step(), n);
        prop_assert_eq!(eng.t_ns(), n * dt);
    }

    /// K-R2: iteration is in entity id order whatever the insertion order.
    #[test]
    fn iteration_follows_entity_ids(order in Just((0u32..40).collect::<Vec<_>>()).prop_shuffle()) {
        let mut w = World::new();
        w.register::<Tag>().unwrap();
        let ids: Vec<_> = (0..40).map(|_| w.spawn()).collect();
        for &i in &order {
            w.insert(ids[i as usize], Tag(i));
        }
        let seen: Vec<u32> = w.iter::<Tag>().map(|(e, t)| { assert_eq!(e.id(), t.0); t.0 }).collect();
        prop_assert_eq!(seen, (0..40).collect::<Vec<_>>());
    }

    /// K-R6: the generator is a function of its seed.
    #[test]
    fn same_seed_same_draws(seed in any::<u64>()) {
        let mut a = synapse_engine_core::Rng::new(seed);
        let mut b = synapse_engine_core::Rng::new(seed);
        let mut c = synapse_engine_core::Rng::new(seed ^ 1);
        let da: Vec<_> = (0..8).map(|_| a.next_u64()).collect();
        let db: Vec<_> = (0..8).map(|_| b.next_u64()).collect();
        let dc: Vec<_> = (0..8).map(|_| c.next_u64()).collect();
        prop_assert_eq!(&da, &db);
        prop_assert_ne!(&da, &dc);
    }

    /// ENG-1 (F1 acceptance): same seed and inputs give the same hash and trace.
    #[test]
    fn eng1_determinism(s in scenario()) {
        let mut a = build(&s);
        let mut b = build(&s);
        a.run_steps(s.steps).unwrap();
        b.run_steps(s.steps).unwrap();
        prop_assert_eq!(a.state_hash(), b.state_hash());
        prop_assert!(same_trace(a.trace(), b.trace()));
    }

    /// ENG-2 (F1 acceptance): rewind to k, then run to N, gives the same hash.
    #[test]
    fn eng2_rewind_then_replay(s in scenario(), frac in 0.0f64..=1.0) {
        let mut eng = build(&s);
        eng.run_steps(s.steps).unwrap();
        let hash = eng.state_hash();
        let trace = eng.trace().to_vec();
        let k = ((s.steps as f64) * frac) as u64;
        eng.rewind_to(k).unwrap();
        prop_assert_eq!(eng.current_step(), k);
        eng.run_steps(s.steps - k).unwrap();
        prop_assert_eq!(eng.state_hash(), hash);
        prop_assert!(same_trace(eng.trace(), &trace));
    }

    /// ENG-2 at the rewind point: the state at k equals a fresh run to k.
    #[test]
    fn eng2_rewind_matches_a_fresh_run(s in scenario(), frac in 0.0f64..=1.0) {
        let k = ((s.steps as f64) * frac) as u64;
        let mut fresh = build(&s);
        fresh.run_steps(k).unwrap();
        let mut eng = build(&s);
        eng.run_steps(s.steps).unwrap();
        eng.rewind_to(k).unwrap();
        prop_assert_eq!(eng.state_hash(), fresh.state_hash());
    }

    /// ENG-3: systems that read each other's outputs give the same state in any order.
    #[test]
    fn eng3_system_order_does_not_change_reads(n in 1u64..200, seed in any::<i64>()) {
        let run = |swap: bool| {
            let mut eng = Engine::new(EngineConfig::default()).unwrap();
            let a = Map { name: "a", input: "b", output: "a", k: 3 };
            let b = Map { name: "b", input: "a", output: "b", k: 5 };
            if swap {
                eng.add_system(Box::new(b)).unwrap();
                eng.add_system(Box::new(a)).unwrap();
            } else {
                eng.add_system(Box::new(a)).unwrap();
                eng.add_system(Box::new(b)).unwrap();
            }
            eng.inject(0, "a", Value::Int(seed)).unwrap();
            eng.run_steps(n).unwrap();
            (eng.state_hash(), eng.trace().to_vec())
        };
        let (h1, t1) = run(false);
        let (h2, t2) = run(true);
        prop_assert_eq!(h1, h2);
        prop_assert!(same_trace(&t1, &t2));
    }
}

#[test]
fn branching_after_a_rewind_drops_pending_inputs() {
    let s = Scenario {
        seed: 1,
        dt_ms: 1,
        steps: 100,
        forces: vec![(80, 5.0)],
        presses: vec![],
    };
    let mut eng = build(&s);
    eng.run_steps(100).unwrap();
    let original = eng.state_hash();
    eng.rewind_to(50).unwrap();
    eng.clear_pending_inputs();
    eng.inject(60 * MS, "force", Value::Real(-5.0)).unwrap();
    eng.run_steps(50).unwrap();
    assert_ne!(eng.state_hash(), original);
    assert_eq!(eng.inputs().count(), 1);
}

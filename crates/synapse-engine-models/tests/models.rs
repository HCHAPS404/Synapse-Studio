//! F5/F6 tests with hand-computed values (`.kiro/specs/synapse-engine/f5-f6-models.md`).

#![allow(clippy::unwrap_used, clippy::expect_used, missing_docs)]

use proptest::prelude::*;
use synapse_engine_core::{Engine, EngineConfig, StepCtx, System, Value};
use synapse_engine_models::{
    Adc, BeamSensor, Conveyor, Cylinder, DcMotor, Encoder, GravityDrop, Gripper, Item, ModelSystem,
    Servo, Stepper, Thermal, Threshold, Transducer, G_UM_S2,
};

const MS: u64 = 1_000_000;

fn first_time(eng: &Engine, name: &str, v: Value) -> Option<u64> {
    eng.trace()
        .iter()
        .find(|c| c.name == name && c.value.same_bits(&v))
        .map(|c| c.t_ns)
}

fn engine() -> Engine {
    Engine::new(EngineConfig {
        snapshot_every: 50,
        snapshot_capacity: 200,
        ..Default::default()
    })
    .unwrap()
}

fn cylinder_engine() -> Engine {
    let mut eng = engine();
    eng.register_component::<Cylinder>().unwrap();
    let w = eng.world_mut().unwrap();
    let e = w.spawn();
    // 100 mm stroke at 0.5 m/s: 500 µm per 1 ms step.
    w.insert(e, Cylinder::monostable("y1", 100_000, 500_000, "a"));
    eng.add_system(Box::new(ModelSystem::<Cylinder>::new()))
        .unwrap();
    eng
}

#[test]
fn m_r1_cylinder_reed_switch_times() {
    let mut eng = cylinder_engine();
    eng.inject(0, "y1", Value::Bool(true)).unwrap();
    eng.run_until(300 * MS).unwrap();
    // pos after step n (n = 1, 2, ...) is 500 n µm; written in that step, visible at n ms.
    assert_eq!(first_time(&eng, "a.retracted", Value::Bool(true)), Some(MS));
    assert_eq!(
        first_time(&eng, "a.retracted", Value::Bool(false)),
        Some(5 * MS)
    ); // 2500 > 2000
    assert_eq!(
        first_time(&eng, "a.extended", Value::Bool(true)),
        Some(196 * MS)
    ); // 98000
    assert_eq!(eng.signal("a.position_um"), Some(Value::Int(100_000)));
    // Coil off: retracts at the same speed.
    eng.inject(300 * MS, "y1", Value::Bool(false)).unwrap();
    eng.run_until(600 * MS).unwrap();
    assert_eq!(eng.signal("a.position_um"), Some(Value::Int(0)));
    assert_eq!(eng.signal("a.retracted"), Some(Value::Bool(true)));
}

#[test]
fn m_r1_bistable_valve_holds_its_position() {
    let mut eng = engine();
    eng.register_component::<Cylinder>().unwrap();
    let w = eng.world_mut().unwrap();
    let e = w.spawn();
    w.insert(
        e,
        Cylinder::monostable("unused", 100_000, 500_000, "b").bistable("y_ext", "y_ret"),
    );
    eng.add_system(Box::new(ModelSystem::<Cylinder>::new()))
        .unwrap();
    // A 10 ms pulse on the extend coil is enough: the valve stays switched.
    eng.inject(0, "y_ext", Value::Bool(true)).unwrap();
    eng.inject(10 * MS, "y_ext", Value::Bool(false)).unwrap();
    eng.run_until(250 * MS).unwrap();
    assert_eq!(eng.signal("b.position_um"), Some(Value::Int(100_000)));
}

#[test]
fn m_r2_dc_motor_first_step_and_steady_speed() {
    let mut eng = engine();
    eng.register_component::<DcMotor>().unwrap();
    let w = eng.world_mut().unwrap();
    let e = w.spawn();
    let motor = DcMotor::new("m", "v", 2.0, 0.05, 0.05, 1e-4, 1e-5);
    let ss = motor.steady_speed(12.0);
    w.insert(e, motor);
    eng.add_system(Box::new(ModelSystem::<DcMotor>::new()))
        .unwrap();
    eng.inject(0, "v", Value::Real(12.0)).unwrap();
    eng.run_steps(1).unwrap();
    // i = 12 / 2 = 6 A; alpha = 0.05 * 6 / 1e-4 = 3000 rad/s²; omega = 3 rad/s after 1 ms.
    let Some(Value::Real(w1)) = eng.signal("m.speed") else {
        panic!()
    };
    assert!((w1 - 3.0).abs() < 1e-9, "{w1}");
    assert_eq!(eng.signal("m.current"), Some(Value::Real(6.0)));
    // Steady state 0.6 / (2e-5 + 2.5e-3) = 238.095... rad/s; tau ≈ 79 ms, 2 s ≈ 25 tau.
    assert!((ss - 0.6 / 0.00252).abs() < 1e-9);
    eng.run_until(2_000 * MS).unwrap();
    let Some(Value::Real(w2)) = eng.signal("m.speed") else {
        panic!()
    };
    assert!(((w2 - ss) / ss).abs() < 1e-6, "{w2} vs {ss}");
}

fn stepper_run(max_pps: u64) -> Engine {
    let mut eng = engine();
    eng.register_component::<Stepper>().unwrap();
    let w = eng.world_mut().unwrap();
    let e = w.spawn();
    w.insert(e, Stepper::new("s", "step", "dir", 200, max_pps));
    eng.add_system(Box::new(ModelSystem::<Stepper>::new()))
        .unwrap();
    eng.inject(0, "dir", Value::Bool(true)).unwrap();
    for k in 0..50 {
        eng.inject(2 * k * MS, "step", Value::Bool(true)).unwrap();
        eng.inject((2 * k + 1) * MS, "step", Value::Bool(false))
            .unwrap();
    }
    eng.run_until(120 * MS).unwrap();
    eng
}

#[test]
fn m_r3_stepper_angle_and_lost_steps() {
    // 50 rising edges, 2 ms apart, under a 1000 pulses/s limit: 50 steps = 90°.
    let eng = stepper_run(1000);
    assert_eq!(eng.signal("s.angle_deg"), Some(Value::Real(90.0)));
    assert_eq!(eng.signal("s.lost_steps"), Some(Value::Int(0)));
    // Limit 100 pulses/s (10 ms): accepted at 0, 10, ..., 90 ms → 10 steps, 40 lost.
    let eng = stepper_run(100);
    assert_eq!(eng.signal("s.angle_deg"), Some(Value::Real(18.0)));
    assert_eq!(eng.signal("s.lost_steps"), Some(Value::Int(40)));
}

#[test]
fn m_r4_servo_slew_time() {
    let mut eng = engine();
    eng.register_component::<Servo>().unwrap();
    let w = eng.world_mut().unwrap();
    let e = w.spawn();
    w.insert(e, Servo::new("sv", "cmd", 0.0, 180.0, 600.0));
    eng.add_system(Box::new(ModelSystem::<Servo>::new()))
        .unwrap();
    eng.inject(0, "cmd", Value::Real(90.0)).unwrap();
    // 0.6° per 1 ms step: 90° after 150 steps.
    eng.run_steps(149).unwrap();
    let Some(Value::Real(a)) = eng.signal("sv.angle_deg") else {
        panic!()
    };
    assert!(a < 89.5, "{a}");
    eng.run_steps(2).unwrap();
    let Some(Value::Real(a)) = eng.signal("sv.angle_deg") else {
        panic!()
    };
    assert!((a - 90.0).abs() < 1e-9, "{a}");
    // A command beyond the range is clamped.
    eng.inject(0, "cmd", Value::Real(500.0)).unwrap();
    eng.run_steps(400).unwrap();
    assert_eq!(eng.signal("sv.angle_deg"), Some(Value::Real(180.0)));
}

#[test]
fn m_r5_adc_codes() {
    let adc = Adc::new("v", "c", 5.0, 10);
    assert_eq!(adc.convert(2.5), 512);
    assert_eq!(adc.convert(5.0), 1023);
    assert_eq!(adc.convert(4.999), 1023);
    assert_eq!(adc.convert(0.004), 0);
    assert_eq!(adc.convert(0.005), 1);
    assert_eq!(adc.convert(-1.0), 0);
    assert_eq!(adc.convert(f64::NAN), 0);
}

/// Stops the belt while the sensor sees a bottle: `motor = !s1`.
struct StopAtSensor;

impl System for StopAtSensor {
    fn name(&self) -> &str {
        "stop_at_sensor"
    }
    fn run(&self, ctx: &mut StepCtx<'_>) {
        let seen = ctx.read("s1") == Some(Value::Bool(true));
        ctx.write("motor", Value::Bool(!seen)).unwrap();
    }
}

fn bottling(start_um: i64) -> Engine {
    let mut eng = engine();
    eng.register_component::<Conveyor>().unwrap();
    let w = eng.world_mut().unwrap();
    let e = w.spawn();
    // 0.25 m/s: 250 µm per 1 ms step. Bottle radius 30 mm, sensor at 300 mm.
    w.insert(
        e,
        Conveyor::new("motor", 250_000, 1_000_000)
            .with_item(Item {
                name: "bottle".into(),
                pos_um: start_um,
                radius_um: 30_000,
                metal: false,
            })
            .with_sensor(BeamSensor::optical("s1", 300_000))
            .with_sensor(BeamSensor::inductive("cap", 300_000, 5_000)),
    );
    eng.add_system(Box::new(StopAtSensor)).unwrap();
    eng.add_system(Box::new(ModelSystem::<Conveyor>::new()))
        .unwrap();
    eng
}

#[test]
fn m_r6_bottle_stops_at_the_sensor_in_the_same_step() {
    // F5 acceptance. Step 0: motor not yet on (written by the controller, visible at
    // 1 ms). From step 1 the bottle moves 250 µm per step: after step n it is at
    // 250 (n) µm. The beam sees it at 270000 µm (n = 1080), visible at 1081 ms; the
    // controller turns the motor off in step 1081 (visible at 1082 ms) while the belt
    // still moves in step 1081: final position 250 * 1081 = 270250 µm.
    let mut a = bottling(0);
    a.run_until(2_000 * MS).unwrap();
    assert_eq!(first_time(&a, "s1", Value::Bool(true)), Some(1_081 * MS));
    assert_eq!(
        first_time(&a, "motor", Value::Bool(false)),
        Some(1_082 * MS)
    );
    assert_eq!(a.signal("bottle.position_um"), Some(Value::Int(270_250)));
    // A plastic bottle is invisible to the inductive sensor.
    assert_eq!(first_time(&a, "cap", Value::Bool(true)), None);
    // Same step every run.
    let mut b = bottling(0);
    b.run_until(2_000 * MS).unwrap();
    assert_eq!(a.state_hash(), b.state_hash());
}

#[test]
fn m_r6_inductive_sensor_sees_metal() {
    let mut eng = engine();
    eng.register_component::<Conveyor>().unwrap();
    let w = eng.world_mut().unwrap();
    let e = w.spawn();
    w.insert(
        e,
        Conveyor::new("motor", 0, 1_000_000)
            .with_item(Item {
                name: "can".into(),
                pos_um: 330_000,
                radius_um: 30_000,
                metal: true,
            })
            // 30 mm radius + 5 mm range reaches 335 mm: sees the can centred at 330 mm.
            .with_sensor(BeamSensor::inductive("cap", 300_000, 5_000))
            .with_sensor(BeamSensor::optical("beam", 300_000)),
    );
    eng.add_system(Box::new(ModelSystem::<Conveyor>::new()))
        .unwrap();
    eng.run_steps(1).unwrap();
    assert_eq!(eng.signal("cap"), Some(Value::Bool(true)));
    assert_eq!(eng.signal("beam"), Some(Value::Bool(true)));
}

#[test]
fn m_r7_gripper_closes_and_holds() {
    let mut eng = engine();
    eng.register_component::<Gripper>().unwrap();
    let w = eng.world_mut().unwrap();
    let e = w.spawn();
    w.insert(e, Gripper::new("g", "close", "part", 50 * MS));
    eng.add_system(Box::new(ModelSystem::<Gripper>::new()))
        .unwrap();
    eng.inject(0, "close", Value::Bool(true)).unwrap();
    eng.inject(0, "part", Value::Bool(true)).unwrap();
    eng.inject(100 * MS, "close", Value::Bool(false)).unwrap();
    eng.run_until(200 * MS).unwrap();
    // Progress (n + 1) ms after step n: closed in step 49, visible at 50 ms.
    assert_eq!(
        first_time(&eng, "g.closed", Value::Bool(true)),
        Some(50 * MS)
    );
    assert_eq!(
        first_time(&eng, "g.holding", Value::Bool(true)),
        Some(50 * MS)
    );
    assert_eq!(first_time(&eng, "g.closed", Value::Bool(false)), Some(MS));
    assert_eq!(eng.signal("g.holding"), Some(Value::Bool(false)));
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(32))]

    /// Models keep F1's guarantees: rewind then replay gives the same hash.
    #[test]
    fn models_rewind_deterministically(
        coil in prop::collection::vec((0u64..800, any::<bool>()), 0..10),
        start in 0i64..200_000,
        steps in 1u64..800,
        frac in 0.0f64..=1.0,
    ) {
        let mut eng = bottling(start);
        eng.register_component::<Cylinder>().ok(); // already started? no: before run
        for &(t, v) in &coil {
            eng.inject(t * MS, "y1", Value::Bool(v)).unwrap();
        }
        eng.run_steps(steps).unwrap();
        let h = eng.state_hash();
        let k = (steps as f64 * frac) as u64;
        eng.rewind_to(k).unwrap();
        eng.run_steps(steps - k).unwrap();
        prop_assert_eq!(eng.state_hash(), h);
    }
}

fn item(name: &str, pos_um: i64, radius_um: i64) -> Item {
    Item {
        name: name.into(),
        pos_um,
        radius_um,
        metal: false,
    }
}

fn belt(c: Conveyor) -> Engine {
    let mut eng = engine();
    eng.register_component::<Conveyor>().unwrap();
    let w = eng.world_mut().unwrap();
    let e = w.spawn();
    w.insert(e, c);
    eng.add_system(Box::new(ModelSystem::<Conveyor>::new()))
        .unwrap();
    eng
}

#[test]
fn m_r8_m_r9_items_queue_behind_a_stopper_edge_to_edge() {
    // 250 µm per step for 2 s = 500 mm of belt travel, far more than the gaps.
    let c = Conveyor::new("motor", 250_000, 1_000_000)
        .with_item(item("a", 300_000, 30_000))
        .with_item(item("b", 200_000, 30_000))
        .with_item(item("c", 100_000, 20_000))
        .with_stopper("gate", 500_000);
    let mut eng = belt(c);
    eng.inject(0, "motor", Value::Bool(true)).unwrap();
    eng.inject(0, "gate", Value::Bool(true)).unwrap();
    eng.run_steps(2000).unwrap();
    // a: front at the gate; b: touching a; c: touching b.
    assert_eq!(eng.signal("a.position_um"), Some(Value::Int(470_000)));
    assert_eq!(eng.signal("b.position_um"), Some(Value::Int(410_000)));
    assert_eq!(eng.signal("c.position_um"), Some(Value::Int(360_000)));
    // Gate down: the queue moves on and ends packed at the belt end.
    eng.inject(eng.t_ns(), "gate", Value::Bool(false)).unwrap();
    eng.run_steps(4000).unwrap();
    assert_eq!(eng.signal("a.position_um"), Some(Value::Int(970_000)));
    assert_eq!(eng.signal("b.position_um"), Some(Value::Int(910_000)));
    assert_eq!(eng.signal("c.position_um"), Some(Value::Int(860_000)));
}

#[test]
fn m_r11_distance_sensor_reads_the_nearest_edge_upstream() {
    let c = Conveyor::new("motor", 250_000, 1_000_000)
        .with_item(item("near", 400_000, 30_000))
        .with_item(item("far", 100_000, 30_000))
        .with_item(item("past", 800_000, 30_000))
        .with_sensor(BeamSensor::distance("dist", 600_000, 500_000))
        .with_sensor(BeamSensor::distance("empty", 50_000, 300_000));
    let mut eng = belt(c);
    eng.run_steps(1).unwrap();
    // Edge of `near` at 430 mm, sensor at 600 mm; `past` is downstream; nothing before 50 mm.
    assert_eq!(eng.signal("dist"), Some(Value::Int(170_000)));
    assert_eq!(eng.signal("empty"), Some(Value::Int(300_000)));
}

#[test]
fn m_r10_drop_lands_on_the_hand_computed_step() {
    // Semi-implicit Euler at 1 ms: z_n = h − g·dt²·n(n+1)/2 with g·dt² = 9.80665 µm.
    // 0.5 m: n(n+1) ≥ 101 972 first at n = 319 (318·319 = 101 442, 319·320 = 102 080).
    let mut eng = engine();
    eng.register_component::<GravityDrop>().unwrap();
    let w = eng.world_mut().unwrap();
    let e = w.spawn();
    w.insert(e, GravityDrop::new("part", "release", 500_000, G_UM_S2));
    eng.add_system(Box::new(ModelSystem::<GravityDrop>::new()))
        .unwrap();
    eng.inject(0, "release", Value::Bool(true)).unwrap();
    eng.run_steps(318).unwrap();
    assert_eq!(eng.signal("part.landed"), Some(Value::Bool(false)));
    let z: f64 = 500_000.0 - 9.80665 * 318.0 * 319.0 / 2.0;
    assert_eq!(eng.signal("part.z_um"), Some(Value::Int(z.round() as i64)));
    eng.run_steps(1).unwrap();
    assert_eq!(eng.signal("part.landed"), Some(Value::Bool(true)));
    assert_eq!(eng.signal("part.z_um"), Some(Value::Int(0)));
    assert_eq!(eng.signal("part.speed"), Some(Value::Real(0.0)));
    // Release off: back at the top, ready for the next drop.
    eng.inject(eng.t_ns(), "release", Value::Bool(false))
        .unwrap();
    eng.run_steps(1).unwrap();
    assert_eq!(eng.signal("part.z_um"), Some(Value::Int(500_000)));
}

#[test]
fn m_r12_thermal_reaches_63_percent_after_one_time_constant() {
    let mut eng = engine();
    eng.register_component::<Thermal>().unwrap();
    let w = eng.world_mut().unwrap();
    let e = w.spawn();
    w.insert(e, Thermal::new("tank", "heater", 20.0, 50.0, 1.0, 20.0));
    eng.add_system(Box::new(ModelSystem::<Thermal>::new()))
        .unwrap();
    // A real power of 1.0 is full power, like a boolean `true`.
    eng.inject(0, "heater", Value::Real(1.0)).unwrap();
    eng.run_steps(1000).unwrap();
    let Some(Value::Real(t)) = eng.signal("tank.temp_c") else {
        panic!("no temperature")
    };
    let want = 20.0 + 50.0 * (1.0 - (-1.0f64).exp());
    assert!((t - want).abs() < 1e-9, "{t} vs {want}");
    // Half power settles at ambient + rise/2.
    eng.inject(eng.t_ns(), "heater", Value::Real(0.5)).unwrap();
    eng.run_steps(20_000).unwrap();
    let Some(Value::Real(t)) = eng.signal("tank.temp_c") else {
        panic!("no temperature")
    };
    assert!((t - 45.0).abs() < 1e-6, "{t}");
}

#[test]
fn m_r13_m_r14_m_r15_transducer_threshold_encoder() {
    let lm35 = Transducer::new("t", "v", 0.01, 0.0, 0.0, 1.5);
    assert!((lm35.convert(25.0) - 0.25).abs() < 1e-12);
    assert_eq!(lm35.convert(500.0), 1.5);
    assert_eq!(lm35.convert(f64::NAN), 0.0);

    let mut sw = Threshold::new("x", "s", 30.0, 25.0);
    let mut seen = Vec::new();
    for x in [29.0, 30.0, 27.0, 25.1, 25.0, 28.0] {
        use synapse_engine_models::Model;
        sw.step(x, 0, MS);
        seen.push(sw.on);
    }
    assert_eq!(seen, [false, true, true, true, false, false]);

    let enc = Encoder::new("deg", "counts", 100);
    assert_eq!(enc.counts_at(90.0), 100);
    assert_eq!(enc.counts_at(360.0), 400);
    assert_eq!(enc.counts_at(-1.0), -2);
    assert_eq!(enc.counts_at(f64::NAN), 0);
}

#[test]
fn m_r15_dc_motor_publishes_its_angle() {
    let mut eng = engine();
    eng.register_component::<DcMotor>().unwrap();
    let w = eng.world_mut().unwrap();
    let e = w.spawn();
    w.insert(e, DcMotor::new("m", "v", 2.0, 0.05, 0.05, 1e-4, 1e-5));
    eng.add_system(Box::new(ModelSystem::<DcMotor>::new()))
        .unwrap();
    eng.inject(0, "v", Value::Real(6.0)).unwrap();
    eng.run_steps(500).unwrap();
    let Some(Value::Real(a)) = eng.signal("m.angle_deg") else {
        panic!("no angle")
    };
    assert!(a > 0.0);
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(48))]

    /// M-R8: whatever the stoppers do, items keep their order and never overlap.
    #[test]
    fn items_never_overlap(
        gaps in prop::collection::vec((0i64..80_000, 5_000i64..40_000), 1..6),
        toggles in prop::collection::vec((0u64..3000, any::<bool>()), 0..8),
        gate in 100_000i64..900_000,
        steps in 1u64..3000,
    ) {
        // Items placed back to front without overlap, at least one radius from 0.
        let mut c = Conveyor::new("motor", 400_000, 1_000_000).with_stopper("gate", gate);
        let mut pos = 0i64;
        let mut placed = Vec::new();
        for (i, &(gap, r)) in gaps.iter().enumerate() {
            pos += r + gap + placed.last().map_or(0, |&(_, pr): &(i64, i64)| pr);
            if pos + r > 1_000_000 { break; }
            placed.push((pos, r));
            c = c.with_item(item(&format!("i{i}"), pos, r));
        }
        let mut eng = belt(c);
        eng.inject(0, "motor", Value::Bool(true)).unwrap();
        for &(t, v) in &toggles {
            eng.inject(t * MS, "gate", Value::Bool(v)).unwrap();
        }
        eng.run_steps(steps).unwrap();
        let now: Vec<i64> = (0..placed.len())
            .map(|i| match eng.signal(&format!("i{i}.position_um")) {
                Some(Value::Int(p)) => p,
                _ => placed[i].0,
            })
            .collect();
        for i in 1..placed.len() {
            prop_assert!(now[i] - now[i - 1] >= placed[i].1 + placed[i - 1].1,
                "{:?} {:?}", now, placed);
        }
        for (i, &(_, r)) in placed.iter().enumerate() {
            prop_assert!(now[i] + r <= 1_000_000);
        }
    }
}

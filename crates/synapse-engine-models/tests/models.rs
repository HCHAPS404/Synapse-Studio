//! F5/F6 tests with hand-computed values (`.kiro/specs/synapse-engine/f5-f6-models.md`).

#![allow(clippy::unwrap_used, clippy::expect_used, missing_docs)]

use proptest::prelude::*;
use synapse_engine_core::{Engine, EngineConfig, StepCtx, System, Value};
use synapse_engine_models::{
    Adc, BeamSensor, Conveyor, Cylinder, DcMotor, Gripper, Item, ModelSystem, Servo, Stepper,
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

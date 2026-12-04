//! Builds the machine models of a scene (`models` section) from `synapse-engine-models`.

use std::collections::BTreeSet;

use synapse_engine_core::{Engine, EngineError};
use synapse_engine_models::{
    Adc, BeamSensor, Conveyor, Cylinder, DcMotor, Gripper, Item, ModelSystem, Servo, Stepper,
};

use crate::scene::{ModelDecl, SensorKind};

fn kind(m: &ModelDecl) -> &'static str {
    match m {
        ModelDecl::Cylinder { .. } => "cylinder",
        ModelDecl::Conveyor { .. } => "conveyor",
        ModelDecl::Gripper { .. } => "gripper",
        ModelDecl::DcMotor { .. } => "dc_motor",
        ModelDecl::Stepper { .. } => "stepper",
        ModelDecl::Servo { .. } => "servo",
        ModelDecl::Adc { .. } => "adc",
    }
}

/// Registers the component type and adds one system for every model kind the scene
/// uses, in a fixed order so the step order does not depend on the file order.
pub(crate) fn register_models(
    engine: &mut Engine,
    models: &[ModelDecl],
) -> Result<(), EngineError> {
    let used: BTreeSet<&str> = models.iter().map(kind).collect();
    // Actuators first, then transport, then sensing: each reads last step's signals,
    // so the order only fixes the trace order, not the behaviour.
    for k in [
        "cylinder", "dc_motor", "stepper", "servo", "gripper", "conveyor", "adc",
    ] {
        if !used.contains(k) {
            continue;
        }
        match k {
            "cylinder" => {
                engine.register_component::<Cylinder>()?;
                engine.add_system(Box::new(ModelSystem::<Cylinder>::new()))?;
            }
            "dc_motor" => {
                engine.register_component::<DcMotor>()?;
                engine.add_system(Box::new(ModelSystem::<DcMotor>::new()))?;
            }
            "stepper" => {
                engine.register_component::<Stepper>()?;
                engine.add_system(Box::new(ModelSystem::<Stepper>::new()))?;
            }
            "servo" => {
                engine.register_component::<Servo>()?;
                engine.add_system(Box::new(ModelSystem::<Servo>::new()))?;
            }
            "gripper" => {
                engine.register_component::<Gripper>()?;
                engine.add_system(Box::new(ModelSystem::<Gripper>::new()))?;
            }
            "conveyor" => {
                engine.register_component::<Conveyor>()?;
                engine.add_system(Box::new(ModelSystem::<Conveyor>::new()))?;
            }
            _ => {
                engine.register_component::<Adc>()?;
                engine.add_system(Box::new(ModelSystem::<Adc>::new()))?;
            }
        }
    }
    Ok(())
}

/// Spawns one entity per model, in file order.
pub(crate) fn spawn_models(engine: &mut Engine, models: &[ModelDecl]) -> Result<(), EngineError> {
    let w = engine.world_mut()?;
    for m in models {
        let e = w.spawn();
        match m {
            ModelDecl::Cylinder {
                name,
                coil,
                extend_coil,
                retract_coil,
                stroke_um,
                speed_um_s,
                reed_band_um,
            } => {
                let mut c = Cylinder::monostable(coil, *stroke_um, *speed_um_s, name);
                if !extend_coil.is_empty() && !retract_coil.is_empty() {
                    c = c.bistable(extend_coil, retract_coil);
                }
                if let Some(b) = reed_band_um {
                    c.reed_band_um = *b;
                }
                w.insert(e, c);
            }
            ModelDecl::Conveyor {
                motor,
                speed_um_s,
                length_um,
                items,
                sensors,
            } => {
                let mut c = Conveyor::new(motor, *speed_um_s, *length_um);
                for it in items {
                    c = c.with_item(Item {
                        name: it.name.clone(),
                        pos_um: it.pos_um,
                        radius_um: it.radius_um,
                        metal: it.metal,
                    });
                }
                for s in sensors {
                    c = c.with_sensor(match s.kind {
                        SensorKind::Optical => BeamSensor::optical(&s.signal, s.pos_um),
                        SensorKind::Inductive => {
                            BeamSensor::inductive(&s.signal, s.pos_um, s.range_um)
                        }
                    });
                }
                w.insert(e, c);
            }
            ModelDecl::Gripper {
                name,
                close,
                part,
                close_ms,
            } => {
                w.insert(
                    e,
                    Gripper::new(name, close, part, close_ms.saturating_mul(1_000_000)),
                );
            }
            ModelDecl::DcMotor {
                name,
                voltage,
                r,
                kt,
                ke,
                j,
                b,
            } => {
                w.insert(e, DcMotor::new(name, voltage, *r, *kt, *ke, *j, *b));
            }
            ModelDecl::Stepper {
                name,
                step,
                dir,
                steps_per_rev,
                max_pps,
            } => {
                w.insert(e, Stepper::new(name, step, dir, *steps_per_rev, *max_pps));
            }
            ModelDecl::Servo {
                name,
                command,
                min_deg,
                max_deg,
                slew_deg_s,
            } => {
                w.insert(
                    e,
                    Servo::new(name, command, *min_deg, *max_deg, *slew_deg_s),
                );
            }
            ModelDecl::Adc {
                input,
                output,
                vref,
                bits,
            } => {
                w.insert(e, Adc::new(input, output, *vref, *bits));
            }
        }
    }
    Ok(())
}

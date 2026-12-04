//! Builds the machine models of a scene (`models` section) from `synapse-engine-models`.

use std::collections::BTreeSet;

use synapse_engine_core::{Engine, EngineError};
use synapse_engine_models::{
    Adc, BeamSensor, Conveyor, Cylinder, DcMotor, Encoder, GravityDrop, Gripper, Item, ModelSystem,
    Servo, Stepper, Thermal, Threshold, Transducer, G_UM_S2,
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
        ModelDecl::Thermal { .. } => "thermal",
        ModelDecl::Transducer { .. } => "transducer",
        ModelDecl::Threshold { .. } => "threshold",
        ModelDecl::Encoder { .. } => "encoder",
        ModelDecl::Drop { .. } => "drop",
    }
}

fn add<T: synapse_engine_models::Model>(engine: &mut Engine) -> Result<(), EngineError> {
    engine.register_component::<T>()?;
    engine.add_system(Box::new(ModelSystem::<T>::new()))
}

/// Registers the component type and adds one system for every model kind the scene
/// uses, in a fixed order so the step order does not depend on the file order.
pub(crate) fn register_models(
    engine: &mut Engine,
    models: &[ModelDecl],
) -> Result<(), EngineError> {
    let used: BTreeSet<&str> = models.iter().map(kind).collect();
    // Actuators first, then transport and gravity, then sensing: each reads last step's
    // signals, so the order only fixes the trace order, not the behaviour.
    for k in [
        "cylinder",
        "dc_motor",
        "stepper",
        "servo",
        "gripper",
        "conveyor",
        "drop",
        "thermal",
        "transducer",
        "adc",
        "threshold",
        "encoder",
    ] {
        if !used.contains(k) {
            continue;
        }
        match k {
            "cylinder" => add::<Cylinder>(engine)?,
            "dc_motor" => add::<DcMotor>(engine)?,
            "stepper" => add::<Stepper>(engine)?,
            "servo" => add::<Servo>(engine)?,
            "gripper" => add::<Gripper>(engine)?,
            "conveyor" => add::<Conveyor>(engine)?,
            "drop" => add::<GravityDrop>(engine)?,
            "thermal" => add::<Thermal>(engine)?,
            "transducer" => add::<Transducer>(engine)?,
            "adc" => add::<Adc>(engine)?,
            "threshold" => add::<Threshold>(engine)?,
            _ => add::<Encoder>(engine)?,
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
                stoppers,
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
                        SensorKind::Distance => {
                            BeamSensor::distance(&s.signal, s.pos_um, s.range_um)
                        }
                    });
                }
                for s in stoppers {
                    c = c.with_stopper(&s.signal, s.pos_um);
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
            ModelDecl::Thermal {
                name,
                heater,
                ambient_c,
                rise_c,
                tau_s,
                initial_c,
            } => {
                w.insert(
                    e,
                    Thermal::new(
                        name,
                        heater,
                        *ambient_c,
                        *rise_c,
                        *tau_s,
                        initial_c.unwrap_or(*ambient_c),
                    ),
                );
            }
            ModelDecl::Transducer {
                input,
                output,
                gain,
                offset,
                min,
                max,
            } => {
                w.insert(
                    e,
                    Transducer::new(
                        input,
                        output,
                        *gain,
                        *offset,
                        min.unwrap_or(f64::NEG_INFINITY),
                        max.unwrap_or(f64::INFINITY),
                    ),
                );
            }
            ModelDecl::Threshold {
                input,
                output,
                on_above,
                off_below,
            } => {
                w.insert(e, Threshold::new(input, output, *on_above, *off_below));
            }
            ModelDecl::Encoder { input, output, ppr } => {
                w.insert(e, Encoder::new(input, output, *ppr));
            }
            ModelDecl::Drop {
                name,
                release,
                height_um,
                g_um_s2,
            } => {
                w.insert(
                    e,
                    GravityDrop::new(name, release, *height_um, g_um_s2.unwrap_or(G_UM_S2)),
                );
            }
        }
    }
    Ok(())
}

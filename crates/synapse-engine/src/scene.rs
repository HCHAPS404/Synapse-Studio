//! The `.scene.json` format (version 1) and its checks (`NE1205`).

use std::collections::{BTreeMap, BTreeSet};

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use synapse_engine_core::{Value, ValueKind};

/// Value of the `format` field.
pub const SCENE_FORMAT: &str = "synapse-scene";
/// The only supported `version`.
pub const SCENE_VERSION: u32 = 1;

/// A digital-twin scene.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Scene {
    /// Always `"synapse-scene"`.
    pub format: String,
    /// Format version; `1`.
    pub version: u32,
    /// Scene name shown in the UI.
    pub name: String,
    /// Free text.
    #[serde(default)]
    pub description: String,
    /// Engine settings.
    #[serde(default)]
    pub engine: EngineSettings,
    /// Signals with their type and initial value.
    #[serde(default)]
    pub signals: Vec<SignalDecl>,
    /// Visible objects.
    #[serde(default)]
    pub entities: Vec<EntityDecl>,
    /// Virtual devices.
    #[serde(default)]
    pub devices: Vec<DeviceDecl>,
    /// Inputs scheduled before the run starts.
    #[serde(default)]
    pub inputs: Vec<InputDecl>,
    /// Machine models (cylinders, conveyors, drives, sensors), from
    /// `synapse-engine-models`. Optional, so version 1 files without it stay valid.
    #[serde(default)]
    pub models: Vec<ModelDecl>,
}

/// A machine model. Output signals are named after `name` (for example
/// `<name>.extended`), as in `synapse-engine-models`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum ModelDecl {
    /// Pneumatic cylinder with a 5/2 monostable valve (`coil`) or a bistable valve
    /// (`extend_coil` and `retract_coil`), and reed switches.
    Cylinder {
        /// Name.
        name: String,
        /// Monostable coil signal (ignored when both bistable coils are given).
        #[serde(default)]
        coil: String,
        /// Bistable extend coil.
        #[serde(default)]
        extend_coil: String,
        /// Bistable retract coil.
        #[serde(default)]
        retract_coil: String,
        /// Stroke (µm).
        stroke_um: i64,
        /// Speed in both directions (µm/s).
        speed_um_s: i64,
        /// Reed sensing band (µm); 2 mm when absent.
        #[serde(default)]
        reed_band_um: Option<i64>,
    },
    /// Belt with items and beam sensors.
    Conveyor {
        /// Motor signal.
        motor: String,
        /// Belt speed (µm/s).
        speed_um_s: i64,
        /// Belt length (µm).
        length_um: i64,
        /// Items on the belt.
        #[serde(default)]
        items: Vec<ItemDecl>,
        /// Sensors along the belt.
        #[serde(default)]
        sensors: Vec<SensorDecl>,
        /// Stoppers along the belt.
        #[serde(default)]
        stoppers: Vec<StopperDecl>,
    },
    /// Gripper closing in `close_ms`.
    Gripper {
        /// Name.
        name: String,
        /// Close command signal.
        close: String,
        /// Part-present signal.
        part: String,
        /// Closing time (ms).
        close_ms: u64,
    },
    /// DC motor.
    DcMotor {
        /// Name.
        name: String,
        /// Armature voltage signal (V).
        voltage: String,
        /// Resistance (Ω).
        r: f64,
        /// Torque constant (N·m/A).
        kt: f64,
        /// Back-EMF constant (V·s/rad).
        ke: f64,
        /// Inertia (kg·m²).
        j: f64,
        /// Viscous friction (N·m·s/rad).
        b: f64,
    },
    /// Stepper with step/dir inputs.
    Stepper {
        /// Name.
        name: String,
        /// Step pulse signal.
        step: String,
        /// Direction signal.
        dir: String,
        /// Full steps per revolution.
        steps_per_rev: i64,
        /// Pull-out rate (pulses/s).
        max_pps: u64,
    },
    /// Hobby servo.
    Servo {
        /// Name.
        name: String,
        /// Command signal (degrees).
        command: String,
        /// Range (degrees).
        min_deg: f64,
        /// Range (degrees).
        max_deg: f64,
        /// Slew rate (degrees/s).
        slew_deg_s: f64,
    },
    /// Ideal ADC.
    Adc {
        /// Voltage input signal.
        input: String,
        /// Code output signal.
        output: String,
        /// Reference (V).
        vref: f64,
        /// Bits.
        bits: u32,
    },
    /// Body heated by a heater with one time constant; outputs `<name>.temp_c`.
    Thermal {
        /// Name.
        name: String,
        /// Heater signal: bool (on = full power) or real power 0..1.
        heater: String,
        /// Ambient temperature (°C).
        ambient_c: f64,
        /// Rise above ambient at full power (°C).
        rise_c: f64,
        /// Time constant (s).
        tau_s: f64,
        /// Start temperature (°C); ambient when absent.
        #[serde(default)]
        initial_c: Option<f64>,
    },
    /// Linear transducer `out = clamp(gain · in + offset, min, max)`.
    Transducer {
        /// Input signal.
        input: String,
        /// Output signal (real).
        output: String,
        /// Gain.
        gain: f64,
        /// Offset.
        #[serde(default)]
        offset: f64,
        /// Lowest output; unbounded when absent.
        #[serde(default)]
        min: Option<f64>,
        /// Highest output; unbounded when absent.
        #[serde(default)]
        max: Option<f64>,
    },
    /// Switch with hysteresis: on at `input ≥ on_above`, off at `input ≤ off_below`.
    Threshold {
        /// Input signal.
        input: String,
        /// Output signal (bool).
        output: String,
        /// Switch-on level.
        on_above: f64,
        /// Switch-off level.
        off_below: f64,
    },
    /// Quadrature encoder on an angle signal in degrees.
    Encoder {
        /// Angle input signal (degrees).
        input: String,
        /// Counts output signal.
        output: String,
        /// Pulses per revolution per channel.
        ppr: u32,
    },
    /// Body dropped under gravity while `release` is on; outputs `<name>.z_um`,
    /// `<name>.landed` and `<name>.speed` (m/s).
    Drop {
        /// Name.
        name: String,
        /// Release signal.
        release: String,
        /// Start height (µm).
        height_um: i64,
        /// Gravity (µm/s²); 9 806 650 when absent.
        #[serde(default)]
        g_um_s2: Option<i64>,
    },
}

/// A gate across a conveyor.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct StopperDecl {
    /// Signal that raises it.
    pub signal: String,
    /// Position along the belt (µm).
    pub pos_um: i64,
}

/// An item on a conveyor.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ItemDecl {
    /// Name; its position is published as `<name>.position_um`.
    pub name: String,
    /// Centre position (µm).
    pub pos_um: i64,
    /// Radius along the belt (µm).
    pub radius_um: i64,
    /// Seen by inductive sensors.
    #[serde(default)]
    pub metal: bool,
}

/// Type of a conveyor sensor.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SensorKind {
    /// Through-beam: any item.
    Optical,
    /// Proximity: metal items only, within `range_um`.
    Inductive,
    /// Distance (int µm) to the nearest item upstream, at most `range_um`.
    Distance,
}

/// A sensor across the belt.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SensorDecl {
    /// Output signal.
    pub signal: String,
    /// Position (µm).
    pub pos_um: i64,
    /// Type.
    pub kind: SensorKind,
    /// Sensing range of an inductive sensor (µm).
    #[serde(default)]
    pub range_um: i64,
}

/// Axis of a motion binding.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Axis {
    /// x.
    X,
    /// y.
    Y,
    /// z.
    Z,
}

/// Moves an entity along one axis with a signal:
/// `position[axis] = transform.position[axis] + scale * signal`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MotionDecl {
    /// Signal (int or real).
    pub signal: String,
    /// Axis.
    pub axis: Axis,
    /// Metres per signal unit (1e-6 for a `position_um` signal).
    pub scale: f64,
}

/// Engine settings (see `EngineConfig` in `synapse-engine-core`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields, default)]
pub struct EngineSettings {
    /// Step size in nanoseconds.
    pub dt_ns: u64,
    /// Random seed.
    pub seed: u64,
    /// Steps between snapshots.
    pub snapshot_every: u64,
    /// Snapshots kept.
    pub snapshot_capacity: usize,
}

impl Default for EngineSettings {
    fn default() -> Self {
        Self {
            dt_ns: 1_000_000,
            seed: 0,
            snapshot_every: 100,
            snapshot_capacity: 64,
        }
    }
}

/// Signal type in a scene file.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SignalKind {
    /// Boolean.
    Bool,
    /// 64-bit integer.
    Int,
    /// 64-bit real.
    Real,
}

impl SignalKind {
    /// The kernel type of this kind.
    pub fn core(self) -> ValueKind {
        match self {
            SignalKind::Bool => ValueKind::Bool,
            SignalKind::Int => ValueKind::Int,
            SignalKind::Real => ValueKind::Real,
        }
    }
}

/// A value in a scene file: a JSON boolean or number.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum SceneValue {
    /// Boolean.
    Bool(bool),
    /// Integer.
    Int(i64),
    /// Real.
    Real(f64),
}

impl SceneValue {
    /// The value as the given type; an integer is accepted for a real.
    pub fn to_kind(self, kind: SignalKind) -> Option<Value> {
        match (self, kind) {
            (SceneValue::Bool(b), SignalKind::Bool) => Some(Value::Bool(b)),
            (SceneValue::Int(i), SignalKind::Int) => Some(Value::Int(i)),
            (SceneValue::Int(i), SignalKind::Real) => Some(Value::Real(i as f64)),
            (SceneValue::Real(r), SignalKind::Real) => Some(Value::Real(r)),
            _ => None,
        }
    }

    /// The value with its own type.
    pub fn to_value(self) -> Value {
        match self {
            SceneValue::Bool(b) => Value::Bool(b),
            SceneValue::Int(i) => Value::Int(i),
            SceneValue::Real(r) => Value::Real(r),
        }
    }
}

/// A declared signal.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SignalDecl {
    /// Signal name.
    pub name: String,
    /// Type.
    pub kind: SignalKind,
    /// Value at `t = 0`; false, 0 or 0.0 when absent.
    #[serde(default)]
    pub initial: Option<SceneValue>,
    /// How the lab shows and drives it; the engine ignores it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ui: Option<SignalUi>,
}

/// Lab hints for a signal: label, unit and the range of its slider.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SignalUi {
    /// The lab shows a control for it: a switch (bool) or a slider (int, real).
    #[serde(default)]
    pub input: bool,
    /// Label shown instead of the signal name.
    #[serde(default)]
    pub label: Option<String>,
    /// Unit shown after the value (`°C`, `V`, `mm`…).
    #[serde(default)]
    pub unit: Option<String>,
    /// Slider minimum.
    #[serde(default)]
    pub min: Option<f64>,
    /// Slider maximum.
    #[serde(default)]
    pub max: Option<f64>,
    /// Slider step.
    #[serde(default)]
    pub step: Option<f64>,
    /// Shown value = signal × scale (e.g. 0.001 to show µm as mm).
    #[serde(default)]
    pub scale: Option<f64>,
}

/// Position, orientation (unit quaternion `x, y, z, w`) and scale, in metres.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields, default)]
pub struct TransformDecl {
    /// Position.
    pub position: [f64; 3],
    /// Orientation as a quaternion `[x, y, z, w]`.
    pub rotation: [f64; 4],
    /// Scale per axis.
    pub scale: [f64; 3],
}

impl Default for TransformDecl {
    fn default() -> Self {
        Self {
            position: [0.0; 3],
            rotation: [0.0, 0.0, 0.0, 1.0],
            scale: [1.0; 3],
        }
    }
}

/// A generic primitive shape (no vendor models).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Shape {
    /// Box with full side lengths.
    Box {
        /// Size along x, y, z.
        size: [f64; 3],
    },
    /// Cylinder along y.
    Cylinder {
        /// Radius.
        radius: f64,
        /// Height.
        height: f64,
    },
    /// Sphere.
    Sphere {
        /// Radius.
        radius: f64,
    },
}

/// How an entity is drawn.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct VisualDecl {
    /// Shape.
    pub shape: Shape,
    /// Colour `#rrggbb`.
    pub color: String,
}

/// Colour driven by a signal: `on_color` while it is true or non-zero.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct IndicatorDecl {
    /// Signal name.
    pub signal: String,
    /// Colour when on.
    pub on_color: String,
    /// Colour when off.
    pub off_color: String,
}

/// A visible object.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct EntityDecl {
    /// Unique id.
    pub id: String,
    /// Display name; the id when empty.
    #[serde(default)]
    pub name: String,
    /// Placement.
    #[serde(default)]
    pub transform: TransformDecl,
    /// Shape and colour; invisible when absent.
    #[serde(default)]
    pub visual: Option<VisualDecl>,
    /// Signal-driven colour.
    #[serde(default)]
    pub indicator: Option<IndicatorDecl>,
    /// Signal-driven movement along one axis.
    #[serde(default)]
    pub motion: Option<MotionDecl>,
    /// Signal-driven turn about one axis.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spin: Option<SpinDecl>,
}

/// Turns an entity about one of its axes: `angle = scale · signal` radians, after its
/// own rotation (servo arm, motor disc).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SpinDecl {
    /// Signal (int or real).
    pub signal: String,
    /// Axis.
    pub axis: Axis,
    /// Radians per signal unit (π/180 for a signal in degrees).
    pub scale: f64,
}

/// A virtual device.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct DeviceDecl {
    /// Unique id.
    pub id: String,
    /// Kind registered in the device registry (`blinker`, later `avr-uno`, ...).
    pub kind: String,
    /// Kind-specific parameters.
    #[serde(default)]
    pub params: BTreeMap<String, SceneValue>,
    /// Device input port → bus signal that drives it.
    #[serde(default)]
    pub inputs: BTreeMap<String, String>,
    /// Device output port → bus signal it is published as.
    #[serde(default)]
    pub outputs: BTreeMap<String, String>,
}

/// A scheduled input.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct InputDecl {
    /// Time in nanoseconds.
    pub t_ns: u64,
    /// A declared signal.
    pub signal: String,
    /// Value of the signal's type.
    pub value: SceneValue,
}

/// JSON Schema of [`Scene`] as canonical text (committed as
/// `spec/schemas/scene.schema.json`).
pub fn scene_schema_json() -> String {
    let mut s = serde_json::to_string_pretty(&schemars::schema_for!(Scene)).unwrap_or_default();
    s.push('\n');
    s
}

/// Checks the rules a schema cannot express. The message names the offending item.
pub(crate) fn validate(scene: &Scene, kinds: &BTreeSet<String>) -> Result<(), String> {
    if scene.format != SCENE_FORMAT {
        return Err(format!(
            "`format` is `{}`, expected `{SCENE_FORMAT}`",
            scene.format
        ));
    }
    if scene.version != SCENE_VERSION {
        return Err(format!(
            "`version` {} is not supported (expected {SCENE_VERSION})",
            scene.version
        ));
    }
    let mut signals = BTreeMap::new();
    for s in &scene.signals {
        if signals.insert(s.name.as_str(), s.kind).is_some() {
            return Err(format!("signal `{}` is declared twice", s.name));
        }
        if let Some(v) = s.initial {
            if v.to_kind(s.kind).is_none() {
                return Err(format!(
                    "the initial value of signal `{}` is not a {}",
                    s.name,
                    s.kind.core()
                ));
            }
        }
    }
    for i in &scene.inputs {
        let Some(&kind) = signals.get(i.signal.as_str()) else {
            return Err(format!(
                "input at {} ns drives `{}`, which is not a declared signal",
                i.t_ns, i.signal
            ));
        };
        if i.value.to_kind(kind).is_none() {
            return Err(format!(
                "input at {} ns gives `{}` a value that is not a {}",
                i.t_ns,
                i.signal,
                kind.core()
            ));
        }
    }
    let mut ids = BTreeSet::new();
    for e in &scene.entities {
        if !ids.insert(e.id.as_str()) {
            return Err(format!("entity id `{}` is used twice", e.id));
        }
        if let Some(m) = &e.motion {
            if !m.scale.is_finite() {
                return Err(format!("entity `{}`: motion scale is not a number", e.id));
            }
        }
        if let Some(s) = &e.spin {
            if !s.scale.is_finite() {
                return Err(format!("entity `{}`: spin scale is not a number", e.id));
            }
        }
    }
    let mut model_names = BTreeSet::new();
    for m in &scene.models {
        let (name, positive): (&str, Vec<(&str, f64)>) = match m {
            ModelDecl::Cylinder {
                name,
                coil,
                extend_coil,
                retract_coil,
                stroke_um,
                speed_um_s,
                ..
            } => {
                if coil.is_empty() && (extend_coil.is_empty() || retract_coil.is_empty()) {
                    return Err(format!(
                        "cylinder `{name}` needs `coil`, or both `extend_coil` and `retract_coil`"
                    ));
                }
                (
                    name,
                    vec![
                        ("stroke_um", *stroke_um as f64),
                        ("speed_um_s", *speed_um_s as f64),
                    ],
                )
            }
            ModelDecl::Conveyor {
                motor,
                length_um,
                items,
                sensors,
                stoppers,
                ..
            } => {
                for it in items {
                    if it.radius_um <= 0 || it.pos_um < 0 || it.pos_um > *length_um {
                        return Err(format!(
                            "item `{}` must have a positive radius and lie on the belt",
                            it.name
                        ));
                    }
                }
                for s in stoppers {
                    if s.pos_um < 0 || s.pos_um > *length_um {
                        return Err(format!("stopper `{}` must lie on the belt", s.signal));
                    }
                }
                for s in sensors {
                    if s.kind == SensorKind::Distance && s.range_um <= 0 {
                        return Err(format!(
                            "distance sensor `{}` needs a positive `range_um`",
                            s.signal
                        ));
                    }
                }
                (motor, vec![("length_um", *length_um as f64)])
            }
            ModelDecl::Gripper { name, close_ms, .. } => {
                (name, vec![("close_ms", *close_ms as f64)])
            }
            ModelDecl::DcMotor { name, r, j, .. } => (name, vec![("r", *r), ("j", *j)]),
            ModelDecl::Stepper {
                name,
                steps_per_rev,
                max_pps,
                ..
            } => (
                name,
                vec![
                    ("steps_per_rev", *steps_per_rev as f64),
                    ("max_pps", *max_pps as f64),
                ],
            ),
            ModelDecl::Servo {
                name, slew_deg_s, ..
            } => (name, vec![("slew_deg_s", *slew_deg_s)]),
            ModelDecl::Adc {
                output, vref, bits, ..
            } => (output, vec![("vref", *vref), ("bits", f64::from(*bits))]),
            ModelDecl::Thermal { name, tau_s, .. } => (name, vec![("tau_s", *tau_s)]),
            ModelDecl::Transducer {
                output,
                gain,
                min,
                max,
                ..
            } => {
                if !gain.is_finite() {
                    return Err(format!("transducer `{output}`: `gain` must be a number"));
                }
                if let (Some(lo), Some(hi)) = (min, max) {
                    if lo > hi {
                        return Err(format!("transducer `{output}`: `min` is above `max`"));
                    }
                }
                (output, vec![])
            }
            ModelDecl::Threshold {
                output,
                on_above,
                off_below,
                ..
            } => {
                if !(on_above.is_finite() && off_below.is_finite()) || off_below > on_above {
                    return Err(format!(
                        "threshold `{output}`: `off_below` must be a number at or below `on_above`"
                    ));
                }
                (output, vec![])
            }
            ModelDecl::Encoder { output, ppr, .. } => (output, vec![("ppr", f64::from(*ppr))]),
            ModelDecl::Drop {
                name,
                height_um,
                g_um_s2,
                ..
            } => (
                name,
                vec![
                    ("height_um", *height_um as f64),
                    ("g_um_s2", g_um_s2.unwrap_or(1) as f64),
                ],
            ),
        };
        if !model_names.insert(name) {
            return Err(format!("model `{name}` is declared twice"));
        }
        for (field, v) in positive {
            if !(v.is_finite() && v > 0.0) {
                return Err(format!(
                    "model `{name}`: `{field}` must be a positive number"
                ));
            }
        }
    }
    let mut devs = BTreeSet::new();
    for d in &scene.devices {
        if !devs.insert(d.id.as_str()) {
            return Err(format!("device id `{}` is used twice", d.id));
        }
        if !kinds.contains(&d.kind) {
            return Err(format!(
                "device `{}` has the unknown kind `{}` (known: {})",
                d.id,
                d.kind,
                kinds.iter().cloned().collect::<Vec<_>>().join(", ")
            ));
        }
    }
    Ok(())
}

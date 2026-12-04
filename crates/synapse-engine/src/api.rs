//! JSON API of the twin: one [`Session`] per loaded scene. Every method returns a JSON
//! object with `"ok": true` and its fields, or
//! `{"ok": false, "error": {"kind": "engine", "code": "NE12xx", "message": "..."}}`.
//! No method panics on bad input. The wasm-bindgen class `SceneEngine` wraps it.
//!
//! ```
//! let scene = r#"{"format": "synapse-scene", "version": 1, "name": "demo",
//!   "devices": [{"id": "uno", "kind": "blinker", "params": {"half_period_ns": 1000000},
//!                "outputs": {"led": "lamp"}}]}"#;
//! let mut s = synapse_engine::Session::load(scene).map_err(|e| e.message)?;
//! let out: serde_json::Value = serde_json::from_str(&s.step(1)).map_err(|e| e.to_string())?;
//! assert_eq!(out["ok"], true);
//! let state: serde_json::Value = serde_json::from_str(&s.state()).map_err(|e| e.to_string())?;
//! assert_eq!(state["signals"]["lamp"], true);
//! # Ok::<(), String>(())
//! ```

use serde_json::{json, Map, Value as Json};
use synapse_engine_core::{DeviceMap, Engine, EngineConfig, EngineError, SignalChange, Value};
use synapse_protocol::{ProtocolVersion, ReplayFile, ReplayHeader, TraceEvent, TraceKind};

use crate::components::{Indicator, Motion, SceneId, Spin, Transform, Visual};
use crate::devices::DeviceRegistry;
use crate::scene::{validate, Axis, Scene, SceneValue, SignalKind};

/// A failed call: an `NE12xx` code and a message.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ApiError {
    /// `NE####` code.
    pub code: String,
    /// Human-readable message.
    pub message: String,
}

impl ApiError {
    fn scene(message: impl Into<String>) -> Self {
        Self {
            code: "NE1205".into(),
            message: format!("NE1205 invalid scene: {}", message.into()),
        }
    }

    /// The error as the JSON text every method returns on failure.
    pub fn to_json(&self) -> String {
        json!({"ok": false, "error": {"kind": "engine", "code": self.code, "message": self.message}})
            .to_string()
    }
}

impl From<EngineError> for ApiError {
    fn from(e: EngineError) -> Self {
        Self {
            code: e.code().into(),
            message: e.to_string(),
        }
    }
}

fn ok(mut fields: Map<String, Json>) -> String {
    fields.insert("ok".into(), Json::Bool(true));
    Json::Object(fields).to_string()
}

fn value_json(v: Value) -> Json {
    match v {
        Value::Bool(b) => Json::Bool(b),
        Value::Int(i) => json!(i),
        Value::Real(r) => json!(r),
    }
}

fn value_text(v: Value) -> String {
    match v {
        Value::Bool(b) => b.to_string(),
        Value::Int(i) => i.to_string(),
        Value::Real(r) => r.to_string(),
    }
}

fn change_json(c: &SignalChange) -> Json {
    json!({"t_ns": c.t_ns, "name": c.name, "value": value_json(c.value)})
}

/// `q · r(axis, angle)`: the rotation `q` followed by a turn of `angle` radians about the
/// entity's own `axis` (quaternions `[x, y, z, w]`).
pub(crate) fn spun(q: [f64; 4], axis: usize, angle: f64) -> [f64; 4] {
    if !angle.is_finite() {
        return q;
    }
    let (s, c) = (angle / 2.0).sin_cos();
    let mut r = [0.0, 0.0, 0.0, c];
    r[axis.min(2)] = s;
    let [x1, y1, z1, w1] = q;
    let [x2, y2, z2, w2] = r;
    [
        w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
        w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
        w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
        w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2,
    ]
}

fn is_on(v: Option<Value>) -> bool {
    match v {
        Some(Value::Bool(b)) => b,
        Some(Value::Int(i)) => i != 0,
        Some(Value::Real(r)) => r != 0.0,
        None => false,
    }
}

/// A loaded scene and its running engine.
pub struct Session {
    name: String,
    engine: Engine,
    /// Declared signal types, so `inject` checks values before the first step.
    kinds: std::collections::BTreeMap<String, SignalKind>,
}

impl Session {
    /// Loads a `.scene.json` text with the built-in device kinds.
    pub fn load(scene_json: &str) -> Result<Self, ApiError> {
        Self::load_with(scene_json, &DeviceRegistry::builtin())
    }

    /// Loads a scene with a given device registry. Any problem in the file is `NE1205`.
    pub fn load_with(scene_json: &str, registry: &DeviceRegistry) -> Result<Self, ApiError> {
        let scene: Scene =
            serde_json::from_str(scene_json).map_err(|e| ApiError::scene(e.to_string()))?;
        validate(&scene, &registry.kinds().into_iter().collect()).map_err(ApiError::scene)?;
        let s = scene.engine;
        let mut engine = Engine::new(EngineConfig {
            dt_ns: s.dt_ns,
            seed: s.seed,
            snapshot_every: s.snapshot_every,
            snapshot_capacity: s.snapshot_capacity,
        })?;
        engine.register_component::<SceneId>()?;
        engine.register_component::<Transform>()?;
        engine.register_component::<Visual>()?;
        engine.register_component::<Indicator>()?;
        engine.register_component::<Motion>()?;
        engine.register_component::<Spin>()?;
        crate::models::register_models(&mut engine, &scene.models)?;
        let world = engine.world_mut()?;
        for d in &scene.entities {
            let e = world.spawn();
            let name = if d.name.is_empty() {
                d.id.clone()
            } else {
                d.name.clone()
            };
            world.insert(
                e,
                SceneId {
                    id: d.id.clone(),
                    name,
                },
            );
            world.insert(e, Transform(d.transform));
            if let Some(v) = &d.visual {
                world.insert(e, Visual(v.clone()));
            }
            if let Some(i) = &d.indicator {
                world.insert(e, Indicator(i.clone()));
            }
            if let Some(m) = &d.motion {
                world.insert(e, Motion(m.clone()));
            }
            if let Some(s) = &d.spin {
                world.insert(e, Spin(s.clone()));
            }
        }
        crate::models::spawn_models(&mut engine, &scene.models)?;
        for d in &scene.devices {
            let dev = registry
                .create(&d.kind, &d.id, &d.params)
                .map_err(ApiError::scene)?;
            let mut map = DeviceMap::new();
            for (port, signal) in &d.inputs {
                map = map.input(signal, port);
            }
            for (port, signal) in &d.outputs {
                map = map.output(port, signal);
            }
            engine.add_device(dev, map)?;
        }
        let kinds: std::collections::BTreeMap<String, SignalKind> = scene
            .signals
            .iter()
            .map(|s| (s.name.clone(), s.kind))
            .collect();
        for sig in &scene.signals {
            let v = match sig.initial.and_then(|v| v.to_kind(sig.kind)) {
                Some(v) => v,
                None => match sig.kind {
                    SignalKind::Bool => Value::Bool(false),
                    SignalKind::Int => Value::Int(0),
                    SignalKind::Real => Value::Real(0.0),
                },
            };
            engine.inject(0, &sig.name, v)?;
        }
        for i in &scene.inputs {
            let kind = kinds
                .get(i.signal.as_str())
                .copied()
                .unwrap_or(SignalKind::Real);
            let v = i
                .value
                .to_kind(kind)
                .ok_or_else(|| ApiError::scene("input value type"))?;
            engine.inject(i.t_ns, &i.signal, v)?;
        }
        Ok(Self {
            name: scene.name,
            engine,
            kinds,
        })
    }

    /// The underlying engine (read-only), for native callers and tests.
    pub fn engine(&self) -> &Engine {
        &self.engine
    }

    fn position(&self) -> Map<String, Json> {
        let mut m = Map::new();
        m.insert("step".into(), json!(self.engine.current_step()));
        m.insert("t_ns".into(), json!(self.engine.t_ns()));
        m
    }

    fn result(&self, r: Result<(), EngineError>) -> String {
        match r {
            Ok(()) => ok(self.position()),
            Err(e) => ApiError::from(e).to_json(),
        }
    }

    /// `step(n)`: runs `n` steps.
    pub fn step(&mut self, n: u64) -> String {
        let r = self.engine.run_steps(n);
        self.result(r)
    }

    /// `runUntil(tNs)`: runs while the simulated time is below `t_ns`.
    pub fn run_until(&mut self, t_ns: u64) -> String {
        let r = self.engine.run_until(t_ns);
        self.result(r)
    }

    /// `inject(tNs, signal, valueJson)`: schedules an input; `valueJson` is a JSON
    /// boolean or number. A number is taken as the signal's current type when known.
    pub fn inject(&mut self, t_ns: u64, signal: &str, value_json: &str) -> String {
        let parsed: SceneValue = match serde_json::from_str(value_json) {
            Ok(v) => v,
            Err(_) => {
                return ApiError::scene(format!("`{value_json}` is not a boolean or a number"))
                    .to_json()
            }
        };
        let v = match self.kinds.get(signal) {
            Some(&kind) => match parsed.to_kind(kind) {
                Some(v) => v,
                None => {
                    return ApiError::from(EngineError::SignalType {
                        name: signal.to_string(),
                        expected: kind.core(),
                        found: parsed.to_value().kind(),
                    })
                    .to_json()
                }
            },
            None => match (self.engine.signal(signal), parsed) {
                (Some(Value::Real(_)), SceneValue::Int(i)) => Value::Real(i as f64),
                (_, p) => p.to_value(),
            },
        };
        let r = self.engine.inject(t_ns, signal, v);
        self.result(r)
    }

    /// `state()`: step, time, state hash (16 hex digits) and every signal.
    pub fn state(&self) -> String {
        let mut m = self.position();
        m.insert(
            "hash".into(),
            json!(format!("{:016x}", self.engine.state_hash())),
        );
        let mut signals = Map::new();
        for c in self.engine.trace() {
            signals.entry(c.name.clone()).or_insert(Json::Null);
        }
        for (name, v) in signals.iter_mut() {
            if let Some(val) = self.engine.signal(name) {
                *v = value_json(val);
            }
        }
        m.insert("signals".into(), Json::Object(signals));
        ok(m)
    }

    /// `trace(from)`: signal changes from index `from`, and `next`, the index to ask
    /// for on the next poll.
    pub fn trace(&self, from: usize) -> String {
        let t = self.engine.trace();
        let changes: Vec<Json> = t.iter().skip(from).map(change_json).collect();
        let mut m = Map::new();
        m.insert("changes".into(), Json::Array(changes));
        m.insert("next".into(), json!(t.len()));
        ok(m)
    }

    /// `entities()`: every entity with its transform, shape and current colour.
    pub fn entities(&self) -> String {
        let w = self.engine.world();
        let mut out = Vec::new();
        let number = |name: &str| match self.engine.signal(name) {
            Some(Value::Int(i)) => i as f64,
            Some(Value::Real(r)) => r,
            Some(Value::Bool(b)) => f64::from(u8::from(b)),
            None => 0.0,
        };
        let index = |a: Axis| match a {
            Axis::X => 0,
            Axis::Y => 1,
            Axis::Z => 2,
        };
        for (e, sid) in w.iter::<SceneId>() {
            let mut t = w.get::<Transform>(e).map(|t| t.0).unwrap_or_default();
            if let Some(Motion(m)) = w.get::<Motion>(e) {
                t.position[index(m.axis)] += m.scale * number(&m.signal);
            }
            if let Some(Spin(s)) = w.get::<Spin>(e) {
                t.rotation = spun(t.rotation, index(s.axis), s.scale * number(&s.signal));
            }
            let visual = w.get::<Visual>(e);
            let color = match w.get::<Indicator>(e) {
                Some(Indicator(i)) => Some(if is_on(self.engine.signal(&i.signal)) {
                    i.on_color.clone()
                } else {
                    i.off_color.clone()
                }),
                None => visual.map(|v| v.0.color.clone()),
            };
            out.push(json!({
                "id": sid.id,
                "name": sid.name,
                "position": t.position,
                "rotation": t.rotation,
                "scale": t.scale,
                "shape": visual.map(|v| serde_json::to_value(v.0.shape).unwrap_or(Json::Null)),
                "color": color,
            }));
        }
        let mut m = Map::new();
        m.insert("entities".into(), Json::Array(out));
        ok(m)
    }

    /// `rewind(step)`: goes back to an earlier step (`NE1203`, `NE1204`).
    pub fn rewind(&mut self, step: u64) -> String {
        let r = self.engine.rewind_to(step);
        self.result(r)
    }

    /// `snapshots()`: the steps that can be rewound to without replaying far.
    pub fn snapshots(&self) -> String {
        let mut m = self.position();
        m.insert("steps".into(), json!(self.engine.snapshot_steps()));
        ok(m)
    }

    /// `replay(cell)`: the trace as a `synapse-protocol` replay file (device `twin`,
    /// kind `SIG`), validated before it is returned.
    pub fn replay(&self, cell: &str) -> String {
        let cell = if cell.is_empty() {
            self.name.as_str()
        } else {
            cell
        };
        let events = self
            .engine
            .trace()
            .iter()
            .map(|c| TraceEvent {
                device: "twin".into(),
                t_ns: i64::try_from(c.t_ns).unwrap_or(i64::MAX),
                kind: TraceKind::Sig,
                name: c.name.clone(),
                value: value_text(c.value),
            })
            .collect();
        let file = ReplayFile {
            v: ProtocolVersion,
            header: ReplayHeader {
                cell: cell.into(),
                devices: vec!["twin".into()],
                start_ns: 0,
                schema_version: 1,
            },
            events,
        };
        if let Err(e) = file.validate() {
            return ApiError::scene(e).to_json();
        }
        let mut m = Map::new();
        m.insert(
            "replay".into(),
            serde_json::to_value(&file).unwrap_or(Json::Null),
        );
        ok(m)
    }
}

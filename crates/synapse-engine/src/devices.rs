//! Device registry: device kinds created by name from scene parameters.

use std::collections::BTreeMap;

use synapse_engine_core::{StateHasher, Value, VirtualDevice};

use crate::scene::SceneValue;

/// Creates a device from its id and parameters; the error text names the parameter.
pub type DeviceFactory =
    fn(id: &str, params: &BTreeMap<String, SceneValue>) -> Result<Box<dyn VirtualDevice>, String>;

/// Device kinds known to the scene loader.
///
/// ```
/// use synapse_engine::DeviceRegistry;
/// let reg = DeviceRegistry::builtin();
/// assert!(reg.kinds().contains(&"blinker".to_string()));
/// ```
#[derive(Clone)]
pub struct DeviceRegistry {
    factories: BTreeMap<String, DeviceFactory>,
}

impl Default for DeviceRegistry {
    fn default() -> Self {
        Self::builtin()
    }
}

impl DeviceRegistry {
    /// A registry without any kind.
    pub fn empty() -> Self {
        Self {
            factories: BTreeMap::new(),
        }
    }

    /// The built-in kinds: `blinker` and `bottling_controller`.
    pub fn builtin() -> Self {
        let mut r = Self::empty();
        r.register("blinker", Blinker::create);
        r.register("bottling_controller", BottlingController::create);
        r
    }

    /// Adds or replaces a kind (F7 registers the MCU, PLC, FPGA and robot simulators).
    pub fn register(&mut self, kind: &str, factory: DeviceFactory) {
        self.factories.insert(kind.to_string(), factory);
    }

    /// Kind names in order.
    pub fn kinds(&self) -> Vec<String> {
        self.factories.keys().cloned().collect()
    }

    pub(crate) fn create(
        &self,
        kind: &str,
        id: &str,
        params: &BTreeMap<String, SceneValue>,
    ) -> Result<Box<dyn VirtualDevice>, String> {
        match self.factories.get(kind) {
            Some(f) => f(id, params),
            None => Err(format!("unknown device kind `{kind}`")),
        }
    }
}

/// Generic test device: output `led` toggles every `half_period_ns` while input
/// `enable` is true (default true). Fidelity: behavioural.
#[derive(Debug, Clone)]
pub struct Blinker {
    id: String,
    half_ns: u64,
    enabled: bool,
    level: bool,
    pending: Vec<(String, Value)>,
}

impl Blinker {
    /// A blinker with the given half period.
    pub fn new(id: &str, half_ns: u64) -> Self {
        Self {
            id: id.to_string(),
            half_ns: half_ns.max(1),
            enabled: true,
            level: false,
            pending: Vec::new(),
        }
    }

    fn create(
        id: &str,
        params: &BTreeMap<String, SceneValue>,
    ) -> Result<Box<dyn VirtualDevice>, String> {
        for k in params.keys() {
            if k != "half_period_ns" {
                return Err(format!(
                    "device `{id}`: unknown parameter `{k}` (blinker takes `half_period_ns`)"
                ));
            }
        }
        match params.get("half_period_ns") {
            Some(SceneValue::Int(n)) if *n > 0 => Ok(Box::new(Blinker::new(id, *n as u64))),
            Some(_) => Err(format!(
                "device `{id}`: `half_period_ns` must be a positive integer"
            )),
            None => Err(format!("device `{id}`: missing parameter `half_period_ns`")),
        }
    }

    fn set_level(&mut self, level: bool) {
        if level != self.level {
            self.level = level;
            self.pending.push(("led".into(), Value::Bool(level)));
        }
    }
}

impl VirtualDevice for Blinker {
    fn id(&self) -> &str {
        &self.id
    }
    fn step_to(&mut self, t_ns: u64) {
        let level = self.enabled && (t_ns / self.half_ns) % 2 == 1;
        self.set_level(level);
    }
    fn set_input(&mut self, port: &str, value: Value) {
        if port == "enable" {
            self.enabled = value == Value::Bool(true);
        }
    }
    fn drain_outputs(&mut self) -> Vec<(String, Value)> {
        std::mem::take(&mut self.pending)
    }
    fn boxed_clone(&self) -> Option<Box<dyn VirtualDevice>> {
        Some(Box::new(self.clone()))
    }
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_u64(self.half_ns);
        h.write_bool(self.enabled);
        h.write_bool(self.level);
    }
}

/// Phase of the [`BottlingController`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Phase {
    /// Belt running, waiting for a bottle at the station.
    Run,
    /// Belt stopped, fill valve open.
    Fill,
    /// Capping cylinder extending.
    CapDown,
    /// Capping cylinder retracting.
    CapUp,
    /// Belt running until the bottle leaves the station.
    Release,
}

/// Generic stand-in for the bottling-cell PLC program (route A), until F7 runs the
/// real program on a virtual PLC. Behavioural fidelity.
///
/// Inputs: `start`, `at_station` (beam sensor), `cap_extended`, `cap_retracted`.
/// Outputs: `conveyor`, `fill`, `cap` (cylinder coil), `count` (bottles done).
/// Sequence: run the belt; at the station stop and fill for `fill_ms`; extend the
/// capper to its reed switch, retract it to its reed switch; run the belt until the
/// bottle leaves the beam; count it.
#[derive(Debug, Clone)]
pub struct BottlingController {
    id: String,
    fill_ns: u64,
    start: bool,
    at_station: bool,
    cap_extended: bool,
    cap_retracted: bool,
    phase: Phase,
    phase_since_ns: u64,
    count: i64,
    out: [bool; 3],
    first: bool,
    pending: Vec<(String, Value)>,
}

impl BottlingController {
    /// A stopped controller.
    pub fn new(id: &str, fill_ms: u64) -> Self {
        Self {
            id: id.to_string(),
            fill_ns: fill_ms.saturating_mul(1_000_000),
            start: false,
            at_station: false,
            cap_extended: false,
            cap_retracted: true,
            phase: Phase::Run,
            phase_since_ns: 0,
            count: 0,
            out: [false; 3],
            first: true,
            pending: vec![("count".into(), Value::Int(0))],
        }
    }

    fn create(
        id: &str,
        params: &BTreeMap<String, SceneValue>,
    ) -> Result<Box<dyn VirtualDevice>, String> {
        for k in params.keys() {
            if k != "fill_ms" {
                return Err(format!(
                    "device `{id}`: unknown parameter `{k}` (bottling_controller takes `fill_ms`)"
                ));
            }
        }
        match params.get("fill_ms") {
            Some(SceneValue::Int(n)) if *n > 0 => Ok(Box::new(Self::new(id, *n as u64))),
            None => Ok(Box::new(Self::new(id, 1_000))),
            Some(_) => Err(format!(
                "device `{id}`: `fill_ms` must be a positive integer"
            )),
        }
    }

    fn enter(&mut self, phase: Phase, t_ns: u64) {
        self.phase = phase;
        self.phase_since_ns = t_ns;
    }

    /// Queues the outputs that changed (all of them on the first call).
    fn publish(&mut self, conveyor: bool, fill: bool, cap: bool) {
        let names = ["conveyor", "fill", "cap"];
        for (i, v) in [conveyor, fill, cap].into_iter().enumerate() {
            if self.first || self.out[i] != v {
                self.out[i] = v;
                self.pending.push((names[i].into(), Value::Bool(v)));
            }
        }
        self.first = false;
    }
}

impl VirtualDevice for BottlingController {
    fn id(&self) -> &str {
        &self.id
    }

    fn step_to(&mut self, t_ns: u64) {
        if !self.start {
            self.publish(false, false, false);
            return;
        }
        match self.phase {
            Phase::Run if self.at_station => self.enter(Phase::Fill, t_ns),
            Phase::Fill if t_ns - self.phase_since_ns >= self.fill_ns => {
                self.enter(Phase::CapDown, t_ns)
            }
            Phase::CapDown if self.cap_extended => self.enter(Phase::CapUp, t_ns),
            Phase::CapUp if self.cap_retracted => self.enter(Phase::Release, t_ns),
            Phase::Release if !self.at_station => {
                self.count += 1;
                self.pending.push(("count".into(), Value::Int(self.count)));
                self.enter(Phase::Run, t_ns);
            }
            _ => {}
        }
        let (conveyor, fill, cap) = match self.phase {
            Phase::Run | Phase::Release => (true, false, false),
            Phase::Fill => (false, true, false),
            Phase::CapDown => (false, false, true),
            Phase::CapUp => (false, false, false),
        };
        self.publish(conveyor, fill, cap);
    }

    fn set_input(&mut self, port: &str, value: Value) {
        let v = value == Value::Bool(true);
        match port {
            "start" => self.start = v,
            "at_station" => self.at_station = v,
            "cap_extended" => self.cap_extended = v,
            "cap_retracted" => self.cap_retracted = v,
            _ => {}
        }
    }

    fn drain_outputs(&mut self) -> Vec<(String, Value)> {
        std::mem::take(&mut self.pending)
    }

    fn boxed_clone(&self) -> Option<Box<dyn VirtualDevice>> {
        Some(Box::new(self.clone()))
    }

    fn hash_into(&self, h: &mut StateHasher) {
        h.write_u64(self.fill_ns);
        for b in [
            self.start,
            self.at_station,
            self.cap_extended,
            self.cap_retracted,
        ] {
            h.write_bool(b);
        }
        h.write_u8(self.phase as u8);
        h.write_u64(self.phase_since_ns);
        h.write_i64(self.count);
        for b in self.out {
            h.write_bool(b);
        }
    }
}

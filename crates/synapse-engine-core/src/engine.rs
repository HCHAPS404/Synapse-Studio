//! The engine: fixed-step clock, systems, devices, input journal, snapshots, rewind.

use std::collections::{BTreeMap, VecDeque};

use crate::device::{DeviceMap, DeviceSlot, VirtualDevice};
use crate::error::EngineError;
use crate::hash::StateHasher;
use crate::rng::Rng;
use crate::signal::{SignalBus, SignalChange, Value};
use crate::world::{Component, World};

/// Engine settings.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EngineConfig {
    /// Simulated time of one step in nanoseconds (default 1 ms).
    pub dt_ns: u64,
    /// Seed of the world's random number generator.
    pub seed: u64,
    /// A snapshot is taken every this many steps (default 100).
    pub snapshot_every: u64,
    /// Number of snapshots kept (default 64).
    pub snapshot_capacity: usize,
}

impl Default for EngineConfig {
    fn default() -> Self {
        Self {
            dt_ns: 1_000_000,
            seed: 0,
            snapshot_every: 100,
            snapshot_capacity: 64,
        }
    }
}

/// Logic run once per step. Systems are stateless (`&self`): any memory a system needs
/// lives in a component, so snapshots and the state hash cover it.
pub trait System {
    /// Name used in diagnostics.
    fn name(&self) -> &str;
    /// Runs for one step.
    fn run(&self, ctx: &mut StepCtx<'_>);
}

/// What a system sees during one step. Reads return the values committed at the start
/// of the step; writes are staged and become visible at the start of the next step,
/// so the order of systems never changes what they read.
pub struct StepCtx<'a> {
    world: &'a mut World,
    bus: &'a mut SignalBus,
    rng: &'a mut Rng,
    t_ns: u64,
    dt_ns: u64,
    error: &'a mut Option<EngineError>,
}

impl StepCtx<'_> {
    /// The world.
    pub fn world(&self) -> &World {
        self.world
    }

    /// The world, mutable.
    pub fn world_mut(&mut self) -> &mut World {
        self.world
    }

    /// The world's random number generator.
    pub fn rng(&mut self) -> &mut Rng {
        self.rng
    }

    /// Start time of this step in nanoseconds.
    pub fn t_ns(&self) -> u64 {
        self.t_ns
    }

    /// Step size in nanoseconds.
    pub fn dt_ns(&self) -> u64 {
        self.dt_ns
    }

    /// Value of a signal at the start of the step.
    pub fn read(&self, name: &str) -> Option<Value> {
        self.bus.get(name)
    }

    /// Stages a write. A type change is `NE1202`; the step still completes and
    /// [`Engine::step`] returns the first such error.
    pub fn write(&mut self, name: &str, value: Value) -> Result<(), EngineError> {
        let r = self.bus.stage(name, value);
        if let Err(e) = &r {
            self.error.get_or_insert_with(|| e.clone());
        }
        r
    }
}

/// One external input, applied at the first step boundary at or after `t_ns`.
#[derive(Debug, Clone)]
struct Input {
    t_ns: u64,
    name: String,
    value: Value,
}

struct Snapshot {
    step: u64,
    world: World,
    bus: SignalBus,
    rng: Rng,
    applied: usize,
    trace_len: usize,
    /// The device copies, or the id of the first device that cannot be copied.
    devices: Result<Vec<DeviceSlot>, String>,
}

/// The engine kernel. See the crate documentation for an example.
pub struct Engine {
    config: EngineConfig,
    started: bool,
    step_index: u64,
    world: World,
    bus: SignalBus,
    rng: Rng,
    systems: Vec<Box<dyn System>>,
    devices: Vec<DeviceSlot>,
    journal: Vec<Input>,
    applied: usize,
    trace: Vec<SignalChange>,
    snapshots: VecDeque<Snapshot>,
}

impl Engine {
    /// A new engine. A zero step size, snapshot interval or capacity is `NE1201`.
    pub fn new(config: EngineConfig) -> Result<Self, EngineError> {
        if config.dt_ns == 0 {
            return Err(EngineError::Config("the step size `dt_ns` is 0".into()));
        }
        if config.snapshot_every == 0 {
            return Err(EngineError::Config("`snapshot_every` is 0".into()));
        }
        if config.snapshot_capacity == 0 {
            return Err(EngineError::Config("`snapshot_capacity` is 0".into()));
        }
        Ok(Self {
            config,
            started: false,
            step_index: 0,
            world: World::new(),
            bus: SignalBus::default(),
            rng: Rng::new(config.seed),
            systems: Vec::new(),
            devices: Vec::new(),
            journal: Vec::new(),
            applied: 0,
            trace: Vec::new(),
            snapshots: VecDeque::new(),
        })
    }

    fn setup_open(&self, what: &str) -> Result<(), EngineError> {
        if self.started {
            Err(EngineError::Config(format!(
                "{what} after the first step; set the scene up before running it"
            )))
        } else {
            Ok(())
        }
    }

    /// Registers a component type (before the first step).
    pub fn register_component<T: Component>(&mut self) -> Result<(), EngineError> {
        self.setup_open("a component was registered")?;
        self.world.register::<T>()
    }

    /// Adds a system; systems run in the order they were added (before the first step).
    pub fn add_system(&mut self, system: Box<dyn System>) -> Result<(), EngineError> {
        self.setup_open(&format!("system `{}` was added", system.name()))?;
        self.systems.push(system);
        Ok(())
    }

    /// Adds a virtual device with its signal mapping (before the first step). Device
    /// ids must be unique.
    pub fn add_device(
        &mut self,
        device: Box<dyn VirtualDevice>,
        map: DeviceMap,
    ) -> Result<(), EngineError> {
        self.setup_open(&format!("device `{}` was added", device.id()))?;
        if self.devices.iter().any(|d| d.dev.id() == device.id()) {
            return Err(EngineError::Config(format!(
                "two devices have the id `{}`",
                device.id()
            )));
        }
        self.devices.push(DeviceSlot {
            dev: device,
            map,
            last_fed: BTreeMap::new(),
        });
        Ok(())
    }

    /// The world, read-only.
    pub fn world(&self) -> &World {
        &self.world
    }

    /// The world for scene setup (before the first step). Later changes must go
    /// through systems or inputs so that rewind can replay them.
    pub fn world_mut(&mut self) -> Result<&mut World, EngineError> {
        self.setup_open("the world was changed from outside a system")?;
        Ok(&mut self.world)
    }

    /// Number of steps done.
    pub fn current_step(&self) -> u64 {
        self.step_index
    }

    /// Step size in nanoseconds.
    pub fn dt_ns(&self) -> u64 {
        self.config.dt_ns
    }

    /// Simulated time in nanoseconds (`current_step * dt_ns`).
    pub fn t_ns(&self) -> u64 {
        self.step_index.saturating_mul(self.config.dt_ns)
    }

    /// Current value of a signal.
    pub fn signal(&self, name: &str) -> Option<Value> {
        self.bus.get(name)
    }

    /// Every committed signal change so far, in time order.
    pub fn trace(&self) -> &[SignalChange] {
        &self.trace
    }

    /// Steps at which snapshots are kept, oldest first.
    pub fn snapshot_steps(&self) -> Vec<u64> {
        self.snapshots.iter().map(|s| s.step).collect()
    }

    /// Schedules an external input. It is applied at the start of the first step whose
    /// start time is at or after `t_ns` (a time in the past means the next step). A
    /// value whose type differs from the signal's type is `NE1202`.
    pub fn inject(&mut self, t_ns: u64, name: &str, value: Value) -> Result<(), EngineError> {
        self.bus.expect_kind(name, value)?;
        let t_ns = t_ns.max(self.t_ns());
        let at = self.journal.partition_point(|i| i.t_ns <= t_ns);
        self.journal.insert(
            at,
            Input {
                t_ns,
                name: name.to_string(),
                value,
            },
        );
        Ok(())
    }

    /// Every injected input as `(t_ns, signal, value)`, in the order they apply.
    pub fn inputs(&self) -> impl Iterator<Item = (u64, &str, Value)> + '_ {
        self.journal
            .iter()
            .map(|i| (i.t_ns, i.name.as_str(), i.value))
    }

    /// Drops the inputs not applied yet, e.g. to branch history after a rewind.
    pub fn clear_pending_inputs(&mut self) {
        self.journal.truncate(self.applied);
    }

    fn maybe_snapshot(&mut self) {
        if self.step_index % self.config.snapshot_every != 0
            || self.snapshots.back().map(|s| s.step) == Some(self.step_index)
        {
            return;
        }
        let mut devices = Vec::with_capacity(self.devices.len());
        let mut blocked = None;
        for d in &self.devices {
            match d.try_clone() {
                Some(c) => devices.push(c),
                None => {
                    blocked = Some(d.dev.id().to_string());
                    break;
                }
            }
        }
        self.snapshots.push_back(Snapshot {
            step: self.step_index,
            world: self.world.clone(),
            bus: self.bus.clone(),
            rng: self.rng.clone(),
            applied: self.applied,
            trace_len: self.trace.len(),
            devices: blocked.map_or(Ok(devices), Err),
        });
        while self.snapshots.len() > self.config.snapshot_capacity {
            self.snapshots.pop_front();
        }
    }

    /// Advances one step. The step always completes; the first signal type error
    /// raised during it (`NE1202`) is returned afterwards.
    pub fn step(&mut self) -> Result<(), EngineError> {
        self.started = true;
        self.maybe_snapshot();
        let t0 = self.t_ns();
        let t1 = t0.saturating_add(self.config.dt_ns);
        let mut error: Option<EngineError> = None;

        // 1. External inputs due at this boundary, straight to the current values.
        while let Some(input) = self.journal.get(self.applied) {
            if input.t_ns > t0 {
                break;
            }
            if let Err(e) = self
                .bus
                .set_now(&input.name, input.value, t0, &mut self.trace)
            {
                error.get_or_insert(e);
            }
            self.applied += 1;
        }

        // 2. Feed device inputs that changed.
        for slot in &mut self.devices {
            for (signal, port) in &slot.map.inputs {
                let Some(v) = self.bus.get(signal) else {
                    continue;
                };
                let changed = slot.last_fed.get(port).is_none_or(|old| !old.same_bits(&v));
                if changed {
                    slot.dev.set_input(port, v);
                    slot.last_fed.insert(port.clone(), v);
                }
            }
        }

        // 3. Systems in registration order.
        for system in &self.systems {
            let mut ctx = StepCtx {
                world: &mut self.world,
                bus: &mut self.bus,
                rng: &mut self.rng,
                t_ns: t0,
                dt_ns: self.config.dt_ns,
                error: &mut error,
            };
            system.run(&mut ctx);
        }

        // 4. Devices advance to the end of the step and publish their outputs.
        for slot in &mut self.devices {
            slot.dev.step_to(t1);
            for (port, v) in slot.dev.drain_outputs() {
                let name = slot.signal_for(&port);
                if let Err(e) = self.bus.stage(&name, v) {
                    error.get_or_insert(e);
                }
            }
        }

        // 5. Commit staged writes at the end of the step.
        self.bus.commit(t1, &mut self.trace);
        self.step_index += 1;
        error.map_or(Ok(()), Err)
    }

    /// Runs `n` steps.
    pub fn run_steps(&mut self, n: u64) -> Result<(), EngineError> {
        for _ in 0..n {
            self.step()?;
        }
        Ok(())
    }

    /// Runs steps while the simulated time is below `t_ns`.
    pub fn run_until(&mut self, t_ns: u64) -> Result<(), EngineError> {
        while self.t_ns() < t_ns {
            self.step()?;
        }
        Ok(())
    }

    /// Goes back to step `target`: restores the newest snapshot at or before it and
    /// replays the journaled inputs up to it. A target in the future or older than the
    /// oldest snapshot is `NE1203`; a device without copies is `NE1204`.
    pub fn rewind_to(&mut self, target: u64) -> Result<(), EngineError> {
        if target > self.step_index {
            return Err(EngineError::OutOfHistory {
                target,
                reason: format!("the engine is only at step {}", self.step_index),
            });
        }
        let Some(idx) = self.snapshots.iter().rposition(|s| s.step <= target) else {
            let reason = match self.snapshots.front() {
                Some(s) => format!("it is older than the oldest snapshot (step {})", s.step),
                None => "no snapshot has been taken yet".to_string(),
            };
            return Err(EngineError::OutOfHistory { target, reason });
        };
        let snap = &self.snapshots[idx];
        let devices =
            match &snap.devices {
                Ok(list) => {
                    let mut out = Vec::with_capacity(list.len());
                    for d in list {
                        out.push(d.try_clone().ok_or_else(|| {
                            EngineError::DeviceNotSnapshottable(d.dev.id().into())
                        })?);
                    }
                    out
                }
                Err(id) => return Err(EngineError::DeviceNotSnapshottable(id.clone())),
            };
        self.step_index = snap.step;
        self.world = snap.world.clone();
        self.bus = snap.bus.clone();
        self.rng = snap.rng.clone();
        self.applied = snap.applied;
        self.trace.truncate(snap.trace_len);
        self.devices = devices;
        self.snapshots.truncate(idx + 1);
        while self.step_index < target {
            self.step()?;
        }
        Ok(())
    }

    /// 64-bit hash of the whole simulation state: step size, step, random generator,
    /// world, signals and devices. Equal states give equal hashes in every build.
    pub fn state_hash(&self) -> u64 {
        let mut h = StateHasher::new();
        h.write_u64(self.config.dt_ns);
        h.write_u64(self.step_index);
        self.rng.hash_into(&mut h);
        self.world.hash_into(&mut h);
        self.bus.hash_into(&mut h);
        h.write_u64(self.devices.len() as u64);
        for d in &self.devices {
            d.hash_into(&mut h);
        }
        h.finish()
    }
}

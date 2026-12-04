//! Virtual devices: simulators (MCU, PLC, FPGA, robot) stepped by simulated time.

use std::collections::BTreeMap;

use crate::hash::StateHasher;
use crate::signal::Value;

/// A simulator plugged into the engine. The engine calls, once per step and in this
/// order: [`set_input`](Self::set_input) for every mapped input whose bus value
/// changed, [`step_to`](Self::step_to) with the end time of the step, then
/// [`drain_outputs`](Self::drain_outputs).
///
/// ```
/// use synapse_engine_core::{Value, VirtualDevice};
///
/// /// Toggles `led` every `half_ns` of simulated time.
/// #[derive(Clone)]
/// struct Blinker { half_ns: u64, level: bool, pending: Vec<(String, Value)> }
///
/// impl VirtualDevice for Blinker {
///     fn id(&self) -> &str { "blinker" }
///     fn step_to(&mut self, t_ns: u64) {
///         let level = (t_ns / self.half_ns) % 2 == 1;
///         if level != self.level {
///             self.level = level;
///             self.pending.push(("led".into(), Value::Bool(level)));
///         }
///     }
///     fn set_input(&mut self, _port: &str, _value: Value) {}
///     fn drain_outputs(&mut self) -> Vec<(String, Value)> { std::mem::take(&mut self.pending) }
///     fn boxed_clone(&self) -> Option<Box<dyn VirtualDevice>> { Some(Box::new(self.clone())) }
/// }
/// ```
pub trait VirtualDevice {
    /// Unique device id in the scene.
    fn id(&self) -> &str;
    /// Advances the device to `t_ns` of simulated time.
    fn step_to(&mut self, t_ns: u64);
    /// Drives an input pin or signal of the device.
    fn set_input(&mut self, port: &str, value: Value);
    /// Outputs changed since the last call, as `(port, value)`.
    fn drain_outputs(&mut self) -> Vec<(String, Value)>;
    /// A copy for snapshots. `None` (the default) disables rewind (`NE1204`).
    fn boxed_clone(&self) -> Option<Box<dyn VirtualDevice>> {
        None
    }
    /// Feeds the device state to the engine's state hash. The default feeds nothing;
    /// the device still affects the hash through the signals it writes.
    fn hash_into(&self, _h: &mut StateHasher) {}
}

/// Which bus signals feed which device ports and where outputs are published.
/// An output port without a mapping is published as `<device id>.<port>`.
///
/// ```
/// use synapse_engine_core::DeviceMap;
/// let map = DeviceMap::new().input("start_button", "d2").output("d13", "lamp");
/// ```
#[derive(Debug, Clone, Default)]
pub struct DeviceMap {
    /// `(signal, port)` in declaration order.
    pub(crate) inputs: Vec<(String, String)>,
    /// port → signal.
    pub(crate) outputs: BTreeMap<String, String>,
}

impl DeviceMap {
    /// An empty map.
    pub fn new() -> Self {
        Self::default()
    }

    /// Feeds bus `signal` to device input `port`.
    pub fn input(mut self, signal: &str, port: &str) -> Self {
        self.inputs.push((signal.to_string(), port.to_string()));
        self
    }

    /// Publishes device output `port` as bus `signal`.
    pub fn output(mut self, port: &str, signal: &str) -> Self {
        self.outputs.insert(port.to_string(), signal.to_string());
        self
    }
}

/// A device with its mapping and the last values fed to it.
pub(crate) struct DeviceSlot {
    pub(crate) dev: Box<dyn VirtualDevice>,
    pub(crate) map: DeviceMap,
    pub(crate) last_fed: BTreeMap<String, Value>,
}

impl DeviceSlot {
    pub(crate) fn try_clone(&self) -> Option<DeviceSlot> {
        Some(DeviceSlot {
            dev: self.dev.boxed_clone()?,
            map: self.map.clone(),
            last_fed: self.last_fed.clone(),
        })
    }

    pub(crate) fn signal_for(&self, port: &str) -> String {
        match self.map.outputs.get(port) {
            Some(s) => s.clone(),
            None => format!("{}.{}", self.dev.id(), port),
        }
    }

    pub(crate) fn hash_into(&self, h: &mut StateHasher) {
        h.write_str(self.dev.id());
        self.dev.hash_into(h);
        h.write_u64(self.last_fed.len() as u64);
        for (port, v) in &self.last_fed {
            h.write_str(port);
            v.hash_into(h);
        }
    }
}

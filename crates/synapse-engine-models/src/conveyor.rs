//! Conveyor with items and beam sensors (optical and inductive), and a gripper.

use synapse_engine_core::{Component, StateHasher, Value};

use crate::{advance_um, Inputs, Model};

/// An object carried by a conveyor; position of its centre along the belt (µm).
#[derive(Debug, Clone, PartialEq)]
pub struct Item {
    /// Name; its position is published as `<name>.position_um`.
    pub name: String,
    /// Centre position (µm).
    pub pos_um: i64,
    /// Radius along the belt (µm).
    pub radius_um: i64,
    /// Seen by inductive sensors.
    pub metal: bool,
}

/// A sensor across the belt at `pos_um`.
#[derive(Debug, Clone, PartialEq)]
pub struct BeamSensor {
    /// Output signal.
    pub signal: String,
    /// Position along the belt (µm).
    pub pos_um: i64,
    /// Extra sensing distance (µm): 0 for a light beam, the range for an inductive one,
    /// the maximum distance for a distance sensor.
    pub range_um: i64,
    /// Only metal items (inductive).
    pub metal_only: bool,
    /// Measures the distance to the nearest item upstream (int µm) instead of presence.
    pub distance: bool,
}

impl BeamSensor {
    /// An optical through-beam sensor.
    pub fn optical(signal: &str, pos_um: i64) -> Self {
        Self {
            signal: signal.into(),
            pos_um,
            range_um: 0,
            metal_only: false,
            distance: false,
        }
    }

    /// An inductive proximity sensor with a sensing range.
    pub fn inductive(signal: &str, pos_um: i64, range_um: i64) -> Self {
        Self {
            signal: signal.into(),
            pos_um,
            range_um,
            metal_only: true,
            distance: false,
        }
    }

    /// An ultrasonic or laser distance sensor looking upstream (towards lower
    /// positions); it reads `range_um` when nothing is in range (M-R11).
    pub fn distance(signal: &str, pos_um: i64, range_um: i64) -> Self {
        Self {
            signal: signal.into(),
            pos_um,
            range_um,
            metal_only: false,
            distance: true,
        }
    }

    fn sees(&self, it: &Item) -> bool {
        (!self.metal_only || it.metal)
            && (it.pos_um - self.pos_um).abs() <= it.radius_um + self.range_um
    }

    /// Distance to the nearest item edge upstream, at most `range_um`.
    fn measure(&self, items: &[Item]) -> i64 {
        items
            .iter()
            .map(|it| self.pos_um - (it.pos_um + it.radius_um))
            .filter(|d| *d >= 0)
            .min()
            .unwrap_or(self.range_um)
            .min(self.range_um)
    }
}

/// A gate across the belt: while its signal is on, no item front passes `pos_um`.
#[derive(Debug, Clone, PartialEq)]
pub struct Stopper {
    /// Input: stopper up.
    pub signal: String,
    /// Position along the belt (µm).
    pub pos_um: i64,
}

/// A belt that moves its items at `speed_um_s` while the motor signal is on; items stop
/// at the end of the belt.
#[derive(Debug, Clone, PartialEq)]
pub struct Conveyor {
    /// Input: motor on.
    pub motor: String,
    /// Belt speed (µm/s).
    pub speed_um_s: i64,
    /// Belt length (µm).
    pub length_um: i64,
    /// Items on the belt.
    pub items: Vec<Item>,
    /// Sensors along the belt.
    pub sensors: Vec<BeamSensor>,
    /// Stoppers along the belt.
    pub stoppers: Vec<Stopper>,
    rem: i128,
}

impl Conveyor {
    /// An empty conveyor.
    pub fn new(motor: &str, speed_um_s: i64, length_um: i64) -> Self {
        Self {
            motor: motor.into(),
            speed_um_s,
            length_um,
            items: Vec::new(),
            sensors: Vec::new(),
            stoppers: Vec::new(),
            rem: 0,
        }
    }

    /// Adds a stopper.
    pub fn with_stopper(mut self, signal: &str, pos_um: i64) -> Self {
        self.stoppers.push(Stopper {
            signal: signal.into(),
            pos_um,
        });
        self
    }

    /// Adds an item.
    pub fn with_item(mut self, item: Item) -> Self {
        self.items.push(item);
        self
    }

    /// Adds a sensor.
    pub fn with_sensor(mut self, s: BeamSensor) -> Self {
        self.sensors.push(s);
        self
    }
}

impl Component for Conveyor {
    const NAME: &'static str = "conveyor";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_bytes(&self.rem.to_le_bytes());
        h.write_u64(self.stoppers.len() as u64);
        h.write_u64(self.items.len() as u64);
        for it in &self.items {
            h.write_str(&it.name);
            h.write_i64(it.pos_um);
        }
    }
}

impl Model for Conveyor {
    /// Motor on, and which stoppers are up.
    type In = (bool, Vec<bool>);
    fn read(&self, i: &Inputs<'_>) -> (bool, Vec<bool>) {
        (
            i.bool(&self.motor),
            self.stoppers.iter().map(|s| i.bool(&s.signal)).collect(),
        )
    }
    fn step(&mut self, (on, up): (bool, Vec<bool>), _t: u64, dt: u64) {
        if !on {
            return;
        }
        let d = advance_um(self.speed_um_s, dt, &mut self.rem);
        // Front item first (highest position; ties by index, so the order is fixed):
        // each item moves as far as the belt end, a raised stopper it has not passed,
        // and the item in front of it allow (M-R8, M-R9).
        let mut order: Vec<usize> = (0..self.items.len()).collect();
        order.sort_by(|&a, &b| {
            self.items[b]
                .pos_um
                .cmp(&self.items[a].pos_um)
                .then(a.cmp(&b))
        });
        let mut front: Option<(i64, i64)> = None;
        for &k in &order {
            let it = &self.items[k];
            let mut limit = self.length_um - it.radius_um;
            for (s, &raised) in self.stoppers.iter().zip(&up) {
                if raised && it.pos_um + it.radius_um <= s.pos_um {
                    limit = limit.min(s.pos_um - it.radius_um);
                }
            }
            if let Some((p, r)) = front {
                limit = limit.min(p - r - it.radius_um);
            }
            let next = (it.pos_um + d).min(limit).max(it.pos_um.min(limit));
            self.items[k].pos_um = next;
            front = Some((next, self.items[k].radius_um));
        }
    }
    fn outputs(&self) -> Vec<(String, Value)> {
        let mut out: Vec<(String, Value)> = self
            .sensors
            .iter()
            .map(|s| {
                if s.distance {
                    return (s.signal.clone(), Value::Int(s.measure(&self.items)));
                }
                let hit = self.items.iter().any(|it| s.sees(it));
                (s.signal.clone(), Value::Bool(hit))
            })
            .collect();
        for it in &self.items {
            out.push((format!("{}.position_um", it.name), Value::Int(it.pos_um)));
        }
        out
    }
}

/// A gripper that closes in `close_ns` while `close` is on and opens at once when it is
/// off; it holds the part when `part` is present at the moment it finishes closing.
#[derive(Debug, Clone, PartialEq)]
pub struct Gripper {
    /// Input: close command.
    pub close: String,
    /// Input: a part is between the jaws.
    pub part: String,
    /// Output: fully closed.
    pub closed: String,
    /// Output: holding a part.
    pub holding: String,
    /// Closing time (ns).
    pub close_ns: u64,
    /// State: time spent closing (ns).
    pub progress_ns: u64,
    /// State: holding.
    pub held: bool,
}

impl Gripper {
    /// An open gripper; outputs `<name>.closed` and `<name>.holding`.
    pub fn new(name: &str, close: &str, part: &str, close_ns: u64) -> Self {
        Self {
            close: close.into(),
            part: part.into(),
            closed: format!("{name}.closed"),
            holding: format!("{name}.holding"),
            close_ns,
            progress_ns: 0,
            held: false,
        }
    }
}

impl Component for Gripper {
    const NAME: &'static str = "gripper";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_u64(self.progress_ns);
        h.write_bool(self.held);
    }
}

impl Model for Gripper {
    type In = (bool, bool);
    fn read(&self, i: &Inputs<'_>) -> (bool, bool) {
        (i.bool(&self.close), i.bool(&self.part))
    }
    fn step(&mut self, (close, part): (bool, bool), _t: u64, dt: u64) {
        if close {
            let was_closed = self.progress_ns >= self.close_ns;
            self.progress_ns = (self.progress_ns + dt).min(self.close_ns);
            if !was_closed && self.progress_ns >= self.close_ns {
                self.held = part;
            }
        } else {
            self.progress_ns = 0;
            self.held = false;
        }
    }
    fn outputs(&self) -> Vec<(String, Value)> {
        vec![
            (
                self.closed.clone(),
                Value::Bool(self.progress_ns >= self.close_ns),
            ),
            (self.holding.clone(), Value::Bool(self.held)),
        ]
    }
}

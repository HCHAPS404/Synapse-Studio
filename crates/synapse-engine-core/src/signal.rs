//! Signal bus: named values with staged writes (double buffer) and a change trace.

use std::collections::BTreeMap;
use std::fmt;

use crate::error::EngineError;
use crate::hash::StateHasher;

/// Type of a signal value.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum ValueKind {
    /// Boolean.
    Bool,
    /// 64-bit signed integer.
    Int,
    /// 64-bit floating point.
    Real,
}

impl fmt::Display for ValueKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            ValueKind::Bool => "bool",
            ValueKind::Int => "int",
            ValueKind::Real => "real",
        })
    }
}

/// A signal value.
///
/// ```
/// use synapse_engine_core::{Value, ValueKind};
/// assert_eq!(Value::Real(1.5).kind(), ValueKind::Real);
/// ```
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Value {
    /// Boolean.
    Bool(bool),
    /// 64-bit signed integer.
    Int(i64),
    /// 64-bit floating point.
    Real(f64),
}

impl Value {
    /// The type of the value.
    pub fn kind(&self) -> ValueKind {
        match self {
            Value::Bool(_) => ValueKind::Bool,
            Value::Int(_) => ValueKind::Int,
            Value::Real(_) => ValueKind::Real,
        }
    }

    /// Bit-exact equality: unlike `==`, `NaN` equals itself and `-0.0` differs from
    /// `0.0`. Used to decide whether a signal changed.
    pub fn same_bits(&self, other: &Value) -> bool {
        match (self, other) {
            (Value::Bool(a), Value::Bool(b)) => a == b,
            (Value::Int(a), Value::Int(b)) => a == b,
            (Value::Real(a), Value::Real(b)) => a.to_bits() == b.to_bits(),
            _ => false,
        }
    }

    pub(crate) fn hash_into(&self, h: &mut StateHasher) {
        match self {
            Value::Bool(v) => {
                h.write_u8(0);
                h.write_bool(*v);
            }
            Value::Int(v) => {
                h.write_u8(1);
                h.write_i64(*v);
            }
            Value::Real(v) => {
                h.write_u8(2);
                h.write_f64(*v);
            }
        }
    }
}

/// One committed change of a signal.
#[derive(Debug, Clone, PartialEq)]
pub struct SignalChange {
    /// Simulated time of the change in nanoseconds.
    pub t_ns: u64,
    /// Signal name.
    pub name: String,
    /// New value.
    pub value: Value,
}

impl SignalChange {
    /// Bit-exact equality (see [`Value::same_bits`]).
    pub fn same_bits(&self, other: &SignalChange) -> bool {
        self.t_ns == other.t_ns && self.name == other.name && self.value.same_bits(&other.value)
    }
}

/// Current values, staged writes and the type of every signal seen.
#[derive(Debug, Clone, Default)]
pub(crate) struct SignalBus {
    current: BTreeMap<String, Value>,
    staged: BTreeMap<String, Value>,
    kinds: BTreeMap<String, ValueKind>,
}

impl SignalBus {
    pub(crate) fn get(&self, name: &str) -> Option<Value> {
        self.current.get(name).copied()
    }

    fn check_kind(&mut self, name: &str, value: Value) -> Result<(), EngineError> {
        match self.kinds.get(name) {
            Some(&k) if k != value.kind() => Err(EngineError::SignalType {
                name: name.to_string(),
                expected: k,
                found: value.kind(),
            }),
            Some(_) => Ok(()),
            None => {
                self.kinds.insert(name.to_string(), value.kind());
                Ok(())
            }
        }
    }

    /// Checks a value against the signal's type without recording a new type.
    pub(crate) fn expect_kind(&self, name: &str, value: Value) -> Result<(), EngineError> {
        match self.kinds.get(name) {
            Some(&k) if k != value.kind() => Err(EngineError::SignalType {
                name: name.to_string(),
                expected: k,
                found: value.kind(),
            }),
            _ => Ok(()),
        }
    }

    /// Stages a write; it becomes visible at the next commit. The last write wins.
    pub(crate) fn stage(&mut self, name: &str, value: Value) -> Result<(), EngineError> {
        self.check_kind(name, value)?;
        self.staged.insert(name.to_string(), value);
        Ok(())
    }

    /// Writes to the current values at once (external inputs at a step boundary).
    pub(crate) fn set_now(
        &mut self,
        name: &str,
        value: Value,
        t_ns: u64,
        trace: &mut Vec<SignalChange>,
    ) -> Result<(), EngineError> {
        self.check_kind(name, value)?;
        self.apply(name.to_string(), value, t_ns, trace);
        Ok(())
    }

    fn apply(&mut self, name: String, value: Value, t_ns: u64, trace: &mut Vec<SignalChange>) {
        let changed = self
            .current
            .get(&name)
            .is_none_or(|old| !old.same_bits(&value));
        if changed {
            trace.push(SignalChange {
                t_ns,
                name: name.clone(),
                value,
            });
            self.current.insert(name, value);
        }
    }

    /// Moves staged writes to the current values (in name order) and traces changes.
    pub(crate) fn commit(&mut self, t_ns: u64, trace: &mut Vec<SignalChange>) {
        let staged = std::mem::take(&mut self.staged);
        for (name, value) in staged {
            self.apply(name, value, t_ns, trace);
        }
    }

    pub(crate) fn hash_into(&self, h: &mut StateHasher) {
        h.write_u64(self.current.len() as u64);
        for (name, value) in &self.current {
            h.write_str(name);
            value.hash_into(h);
        }
    }
}

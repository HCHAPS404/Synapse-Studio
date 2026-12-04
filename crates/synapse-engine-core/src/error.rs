//! Engine errors (`NE12xx`, documented in `docs/errors/engine.md`).

use crate::signal::ValueKind;

/// An error of the engine kernel. Every variant carries its `NE####` code.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum EngineError {
    /// Invalid configuration or setup (zero step size, zero snapshot interval or
    /// capacity, a component name used by two types, setup after the first step).
    #[error("NE1201 invalid engine configuration: {0}")]
    Config(String),
    /// A signal was written with a type other than the type of its first write.
    #[error("NE1202 signal `{name}` written as {found}, but its type is {expected}")]
    SignalType {
        /// Signal name.
        name: String,
        /// Type of the first write.
        expected: ValueKind,
        /// Type of the rejected write.
        found: ValueKind,
    },
    /// The rewind target is in the future or older than the oldest snapshot.
    #[error("NE1203 cannot rewind to step {target}: {reason}")]
    OutOfHistory {
        /// Requested step.
        target: u64,
        /// Why the step is not available.
        reason: String,
    },
    /// A virtual device does not support copies, so the engine cannot rewind.
    #[error("NE1204 device `{0}` cannot be snapshotted, so rewind is unavailable")]
    DeviceNotSnapshottable(String),
}

impl EngineError {
    /// The `NE####` code of the error.
    ///
    /// ```
    /// use synapse_engine_core::EngineError;
    /// assert_eq!(EngineError::Config("x".into()).code(), "NE1201");
    /// ```
    pub fn code(&self) -> &'static str {
        match self {
            EngineError::Config(_) => "NE1201",
            EngineError::SignalType { .. } => "NE1202",
            EngineError::OutOfHistory { .. } => "NE1203",
            EngineError::DeviceNotSnapshottable(_) => "NE1204",
        }
    }
}

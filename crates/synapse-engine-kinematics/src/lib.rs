//! Robot kinematics for the Synapse Engine (task F4): Denavit–Hartenberg arms with
//! forward kinematics and damped least-squares IK, an analytic SCARA, trapezoidal
//! profiles, synchronised PTP and linear Cartesian motion.
//!
//! All trigonometry goes through `libm`, so native and WASM builds compute the same
//! bits. Spec: `.kiro/specs/synapse-engine/f4-kinematics.md`.
//!
//! ```
//! use synapse_engine_kinematics::{Arm, Joint};
//! let arm = Arm::new(vec![Joint::revolute(1.0, 0.0, 0.0), Joint::revolute(0.5, 0.0, 0.0)]);
//! let p = arm.fk(&[0.0, 0.0])?.pos;
//! assert!((p[0] - 1.5).abs() < 1e-12);
//! # Ok::<(), synapse_engine_kinematics::KinError>(())
//! ```

#![forbid(unsafe_code)]

mod arc;
mod arm;
pub mod math;
mod motion;
mod profile;
mod scara;
mod scurve;

pub use arc::{angle_between, Arc, Circle};
pub use arm::{Arm, IkOptions, Joint, JointKind};
pub use motion::{Linear, Ptp};
pub use profile::Trapezoid;
pub use scara::{Elbow, Scara, ScaraPose};
pub use scurve::SCurve;

/// A kinematics failure.
#[derive(Debug, Clone, PartialEq, thiserror::Error)]
pub enum KinError {
    /// The target is outside the reachable workspace.
    #[error("target out of reach: {0}")]
    Unreachable(String),
    /// The numeric solver did not converge.
    #[error("inverse kinematics did not converge (best position error {pos_err:e} m, orientation error {rot_err:e} rad)")]
    NoConvergence {
        /// Best position error reached.
        pos_err: f64,
        /// Best orientation error reached.
        rot_err: f64,
    },
    /// The number of joint values does not match the arm.
    #[error("expected {expected} joint values, got {got}")]
    JointCount {
        /// Joints of the arm.
        expected: usize,
        /// Values given.
        got: usize,
    },
    /// A solution exists but violates a joint limit.
    #[error("joint {0} would leave its limits")]
    OutOfLimits(usize),
    /// A speed or acceleration limit is not a positive finite number.
    #[error("invalid motion limits: {0}")]
    BadLimits(String),
}

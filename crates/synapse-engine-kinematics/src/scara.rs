//! Analytic SCARA: two horizontal revolute arms, a vertical prismatic axis and a wrist.

use core::f64::consts::PI;

use libm::{atan2, cos, sin, sqrt};

use crate::math::wrap;
use crate::KinError;

/// Elbow configuration of the IK solution.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Elbow {
    /// Positive elbow angle.
    Left,
    /// Negative elbow angle.
    Right,
}

/// TCP pose of a SCARA: position (m) and rotation about the vertical axis (rad).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ScaraPose {
    /// x (m).
    pub x: f64,
    /// y (m).
    pub y: f64,
    /// z (m).
    pub z: f64,
    /// Yaw (rad).
    pub yaw: f64,
}

/// A SCARA with joints `[theta1, theta2, d3, theta4]`; `d3` moves the TCP down.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Scara {
    /// First arm length (m).
    pub l1: f64,
    /// Second arm length (m).
    pub l2: f64,
    /// TCP height at `d3 = 0` (m).
    pub z0: f64,
    /// Stroke of the vertical axis (m).
    pub stroke: f64,
    /// Limit of `|theta1|` (rad).
    pub theta1_max: f64,
    /// Limit of `|theta2|` (rad).
    pub theta2_max: f64,
}

impl Scara {
    /// A generic SCARA with the given arm lengths.
    pub fn new(l1: f64, l2: f64, z0: f64, stroke: f64) -> Self {
        Self {
            l1,
            l2,
            z0,
            stroke,
            theta1_max: PI,
            theta2_max: PI,
        }
    }

    /// Forward kinematics.
    pub fn fk(&self, q: [f64; 4]) -> ScaraPose {
        let [t1, t2, d3, t4] = q;
        ScaraPose {
            x: self.l1 * cos(t1) + self.l2 * cos(t1 + t2),
            y: self.l1 * sin(t1) + self.l2 * sin(t1 + t2),
            z: self.z0 - d3,
            yaw: wrap(t1 + t2 + t4),
        }
    }

    /// Analytic inverse kinematics for the chosen elbow.
    pub fn ik(&self, p: ScaraPose, elbow: Elbow) -> Result<[f64; 4], KinError> {
        let r2 = p.x * p.x + p.y * p.y;
        let c2 = (r2 - self.l1 * self.l1 - self.l2 * self.l2) / (2.0 * self.l1 * self.l2);
        if !(-1.0 - 1e-12..=1.0 + 1e-12).contains(&c2) {
            return Err(KinError::Unreachable(format!(
                "({:.4}, {:.4}) is {:.4} m from the axis; reach is {:.4} to {:.4} m",
                p.x,
                p.y,
                sqrt(r2),
                (self.l1 - self.l2).abs(),
                self.l1 + self.l2
            )));
        }
        let c2 = c2.clamp(-1.0, 1.0);
        let s2 = match elbow {
            Elbow::Left => sqrt(1.0 - c2 * c2),
            Elbow::Right => -sqrt(1.0 - c2 * c2),
        };
        let t2 = atan2(s2, c2);
        let t1 = wrap(atan2(p.y, p.x) - atan2(self.l2 * s2, self.l1 + self.l2 * c2));
        let d3 = self.z0 - p.z;
        if !(-1e-12..=self.stroke + 1e-12).contains(&d3) {
            return Err(KinError::Unreachable(format!(
                "z = {:.4} m needs a stroke of {:.4} m (0 to {:.4})",
                p.z, d3, self.stroke
            )));
        }
        if t1.abs() > self.theta1_max {
            return Err(KinError::OutOfLimits(0));
        }
        if t2.abs() > self.theta2_max {
            return Err(KinError::OutOfLimits(1));
        }
        Ok([t1, t2, d3.clamp(0.0, self.stroke), wrap(p.yaw - t1 - t2)])
    }
}

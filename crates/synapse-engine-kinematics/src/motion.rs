//! Synchronised point-to-point motion and linear Cartesian motion.

use crate::arm::{Arm, IkOptions};
use crate::math::{add, mat_from_quat, norm, quat_from_mat, scale, slerp, sub, Pose, Quat};
use crate::profile::Trapezoid;
use crate::KinError;

/// Joint-space motion where every joint starts and stops together. One profile runs
/// over the normalised path `s` in `[0, 1]`, with limits chosen so that no joint
/// exceeds its own speed or acceleration.
#[derive(Debug, Clone, PartialEq)]
pub struct Ptp {
    from: Vec<f64>,
    to: Vec<f64>,
    delta: Vec<f64>,
    profile: Trapezoid,
}

impl Ptp {
    /// A motion from `from` to `to` with per-joint limits.
    pub fn new(from: &[f64], to: &[f64], v_max: &[f64], a_max: &[f64]) -> Result<Self, KinError> {
        let n = from.len();
        for len in [to.len(), v_max.len(), a_max.len()] {
            if len != n {
                return Err(KinError::JointCount {
                    expected: n,
                    got: len,
                });
            }
        }
        let delta: Vec<f64> = to.iter().zip(from).map(|(b, a)| b - a).collect();
        let mut vs = f64::INFINITY;
        let mut a_s = f64::INFINITY;
        for i in 0..n {
            if !(v_max[i] > 0.0 && a_max[i] > 0.0) {
                return Err(KinError::BadLimits(format!("joint {i}")));
            }
            let d = delta[i].abs();
            if d > 0.0 {
                vs = vs.min(v_max[i] / d);
                a_s = a_s.min(a_max[i] / d);
            }
        }
        let profile = if vs.is_finite() {
            Trapezoid::new(1.0, vs, a_s)?
        } else {
            Trapezoid::new(0.0, 1.0, 1.0)?
        };
        Ok(Self {
            from: from.to_vec(),
            to: to.to_vec(),
            delta,
            profile,
        })
    }

    /// Total time.
    pub fn duration(&self) -> f64 {
        self.profile.duration()
    }

    /// Joint values at time `t` (exactly `to` at the end).
    pub fn sample(&self, t: f64) -> Vec<f64> {
        if t >= self.duration() {
            return self.to.clone();
        }
        let (s, _, _) = self.profile.sample(t);
        self.from
            .iter()
            .zip(&self.delta)
            .map(|(a, d)| a + d * s)
            .collect()
    }

    /// Joint velocities at time `t`.
    pub fn velocity(&self, t: f64) -> Vec<f64> {
        let (_, v, _) = self.profile.sample(t);
        self.delta.iter().map(|d| d * v).collect()
    }
}

/// Straight-line TCP motion with trapezoidal timing and slerp orientation.
#[derive(Debug, Clone)]
pub struct Linear {
    arm: Arm,
    start: Pose,
    end: Pose,
    q_start: Quat,
    q_end: Quat,
    length: f64,
    profile: Trapezoid,
    last: Vec<f64>,
    options: IkOptions,
}

impl Linear {
    /// A line from the TCP pose at `q0` to `target`, with TCP speed and acceleration
    /// limits (m/s, m/s²; rad/s, rad/s² for a pure reorientation).
    pub fn new(
        arm: &Arm,
        q0: &[f64],
        target: Pose,
        v_max: f64,
        a_max: f64,
    ) -> Result<Self, KinError> {
        let start = arm.fk(q0)?;
        let length = norm(sub(target.pos, start.pos));
        let path = if length > 1e-12 {
            length
        } else {
            start.rot.angle_to(&target.rot)
        };
        Ok(Self {
            arm: arm.clone(),
            start,
            end: target,
            q_start: quat_from_mat(&start.rot),
            q_end: quat_from_mat(&target.rot),
            length: path,
            profile: Trapezoid::new(path, v_max, a_max)?,
            last: q0.to_vec(),
            options: IkOptions {
                restarts: 0,
                ..IkOptions::default()
            },
        })
    }

    /// Total time.
    pub fn duration(&self) -> f64 {
        self.profile.duration()
    }

    fn fraction(&self, t: f64) -> f64 {
        if self.length == 0.0 || t >= self.duration() {
            1.0
        } else {
            self.profile.sample(t).0 / self.length
        }
    }

    /// TCP pose at time `t`.
    pub fn pose_at(&self, t: f64) -> Pose {
        let s = self.fraction(t);
        Pose {
            pos: add(self.start.pos, scale(sub(self.end.pos, self.start.pos), s)),
            rot: mat_from_quat(slerp(self.q_start, self.q_end, s)),
        }
    }

    /// Joint values at time `t`, solved from the previous sample so the arm keeps its
    /// configuration along the line. Call with increasing `t`.
    pub fn joints_at(&mut self, t: f64) -> Result<Vec<f64>, KinError> {
        let target = self.pose_at(t);
        // Continuity first; a full search with restarts when the arm must change
        // configuration (for example at a joint limit).
        let q = match self.arm.ik(&target, &self.last, &self.options) {
            Ok(q) => q,
            Err(_) => self.arm.ik(&target, &self.last, &IkOptions::default())?,
        };
        self.last.clone_from(&q);
        Ok(q)
    }
}

//! Serial arms from Denavit–Hartenberg parameters: FK, Jacobian, damped least-squares IK.

use core::f64::consts::PI;

use synapse_engine_core::Rng;

use crate::math::{cross, norm, sub, wrap, Mat3, Pose};
use crate::KinError;

/// Joint type.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum JointKind {
    /// Rotates about its z axis; the joint value is an angle in radians.
    Revolute,
    /// Slides along its z axis; the joint value is a length in metres.
    Prismatic,
}

/// One joint with standard DH parameters `T = Rz(theta) Tz(d) Tx(a) Rx(alpha)`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Joint {
    /// Link length `a` (m).
    pub a: f64,
    /// Link twist `alpha` (rad).
    pub alpha: f64,
    /// Link offset `d` (m); the variable for a prismatic joint is added to it.
    pub d: f64,
    /// Angle `theta` added to a revolute joint's value, or the fixed angle of a
    /// prismatic joint.
    pub offset: f64,
    /// Joint type.
    pub kind: JointKind,
    /// Lower limit.
    pub min: f64,
    /// Upper limit.
    pub max: f64,
}

impl Joint {
    /// A revolute joint with limits `[-pi, pi]`.
    pub fn revolute(a: f64, alpha: f64, d: f64) -> Self {
        Self {
            a,
            alpha,
            d,
            offset: 0.0,
            kind: JointKind::Revolute,
            min: -PI,
            max: PI,
        }
    }

    /// A prismatic joint with limits `[0, 1]` m.
    pub fn prismatic(a: f64, alpha: f64, theta: f64) -> Self {
        Self {
            a,
            alpha,
            d: 0.0,
            offset: theta,
            kind: JointKind::Prismatic,
            min: 0.0,
            max: 1.0,
        }
    }

    /// The same joint with other limits.
    pub fn limits(mut self, min: f64, max: f64) -> Self {
        self.min = min;
        self.max = max;
        self
    }

    /// The same joint with a zero offset.
    pub fn offset(mut self, offset: f64) -> Self {
        self.offset = offset;
        self
    }

    /// Transform of this link for joint value `q`.
    pub fn transform(&self, q: f64) -> Pose {
        let (theta, d) = match self.kind {
            JointKind::Revolute => (q + self.offset, self.d),
            JointKind::Prismatic => (self.offset, self.d + q),
        };
        let (s, c) = (libm::sin(theta), libm::cos(theta));
        Pose {
            rot: Mat3::rot_z(theta).mul(&Mat3::rot_x(self.alpha)),
            pos: [self.a * c, self.a * s, d],
        }
    }

    fn full_turn(&self) -> bool {
        self.kind == JointKind::Revolute && self.max - self.min >= 2.0 * PI - 1e-12
    }

    /// Brings a value into the limits: wraps a full-turn revolute joint, clamps others.
    fn fit(&self, q: f64) -> f64 {
        if self.full_turn() {
            wrap(q)
        } else {
            q.clamp(self.min, self.max)
        }
    }
}

/// Settings of the numeric IK.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct IkOptions {
    /// Iterations per start.
    pub max_iter: usize,
    /// Extra starts from seeded random configurations when the first one fails.
    pub restarts: usize,
    /// Seed of the restarts (deterministic).
    pub seed: u64,
    /// Position tolerance (m).
    pub pos_tol: f64,
    /// Orientation tolerance (rad).
    pub rot_tol: f64,
}

impl Default for IkOptions {
    fn default() -> Self {
        Self {
            // 200 was too few: some reachable poses converge slowly from far starts
            // (proptest case of 2026-12-04, kept as `six_axis_ik_hard_case`).
            max_iter: 2000,
            // 24 left 4 of 3000 random reachable poses unsolved (near the joint-range
            // ends); 64 solved all 3000. Restarts only run when a start fails.
            restarts: 64,
            seed: 1,
            pos_tol: 1e-9,
            rot_tol: 1e-9,
        }
    }
}

/// A serial arm: base transform, joints, tool transform.
#[derive(Debug, Clone, PartialEq)]
pub struct Arm {
    /// Joints from base to flange.
    pub joints: Vec<Joint>,
    /// Pose of the first joint frame in the world.
    pub base: Pose,
    /// Tool (TCP) pose in the flange frame.
    pub tool: Pose,
}

impl Arm {
    /// An arm at the world origin without a tool.
    pub fn new(joints: Vec<Joint>) -> Self {
        Self {
            joints,
            base: Pose::identity(),
            tool: Pose::identity(),
        }
    }

    fn check(&self, q: &[f64]) -> Result<(), KinError> {
        if q.len() == self.joints.len() {
            Ok(())
        } else {
            Err(KinError::JointCount {
                expected: self.joints.len(),
                got: q.len(),
            })
        }
    }

    /// Frames `0..=n`: frame `i` is the pose before joint `i`; the last is the TCP.
    fn frames(&self, q: &[f64]) -> Vec<Pose> {
        let mut out = Vec::with_capacity(self.joints.len() + 1);
        let mut t = self.base;
        for (j, &v) in self.joints.iter().zip(q) {
            out.push(t);
            t = t.compose(&j.transform(v));
        }
        out.push(t.compose(&self.tool));
        out
    }

    /// Forward kinematics: the TCP pose for joint values `q`.
    pub fn fk(&self, q: &[f64]) -> Result<Pose, KinError> {
        self.check(q)?;
        let f = self.frames(q);
        Ok(f[f.len() - 1])
    }

    /// Geometric Jacobian: one column `[v; w]` per joint, in the world frame.
    pub fn jacobian(&self, q: &[f64]) -> Result<Vec<[f64; 6]>, KinError> {
        self.check(q)?;
        let f = self.frames(q);
        let pe = f[f.len() - 1].pos;
        Ok(self
            .joints
            .iter()
            .enumerate()
            .map(|(i, j)| {
                let z = f[i].rot.col(2);
                match j.kind {
                    JointKind::Revolute => {
                        let v = cross(z, sub(pe, f[i].pos));
                        [v[0], v[1], v[2], z[0], z[1], z[2]]
                    }
                    JointKind::Prismatic => [z[0], z[1], z[2], 0.0, 0.0, 0.0],
                }
            })
            .collect())
    }

    /// Whether every value is within its joint's limits.
    pub fn within_limits(&self, q: &[f64]) -> bool {
        q.len() == self.joints.len()
            && self
                .joints
                .iter()
                .zip(q)
                .all(|(j, &v)| v >= j.min - 1e-12 && v <= j.max + 1e-12)
    }

    fn error(&self, q: &[f64], target: &Pose) -> ([f64; 6], f64, f64) {
        let f = self.frames(q);
        let cur = f[f.len() - 1];
        let ep = sub(target.pos, cur.pos);
        let er = cur.rot.error_to(&target.rot);
        (
            [ep[0], ep[1], ep[2], er[0], er[1], er[2]],
            norm(ep),
            cur.rot.angle_to(&target.rot),
        )
    }

    /// Damped least-squares (Levenberg–Marquardt) from one start.
    fn solve_from(&self, target: &Pose, start: &[f64], o: &IkOptions) -> (Vec<f64>, f64, f64) {
        let n = self.joints.len();
        let mut q: Vec<f64> = start
            .iter()
            .zip(&self.joints)
            .map(|(&v, j)| j.fit(v))
            .collect();
        let (mut e, mut pe, mut re) = self.error(&q, target);
        let mut lambda = 1e-2;
        for _ in 0..o.max_iter {
            if pe <= o.pos_tol && re <= o.rot_tol {
                break;
            }

            let Ok(jac) = self.jacobian(&q) else { break };
            // A = J J^T + lambda^2 I (6x6), solve A x = e, dq = J^T x, using only the
            // joints that are free to move.
            let step = |free: &[bool]| -> Option<Vec<f64>> {
                let mut a = [[0.0; 6]; 6];
                for (r, row) in a.iter_mut().enumerate() {
                    for (c, cell) in row.iter_mut().enumerate() {
                        *cell = jac
                            .iter()
                            .zip(free)
                            .filter(|(_, &f)| f)
                            .map(|(col, _)| col[r] * col[c])
                            .sum();
                    }
                    row[r] += lambda * lambda;
                }
                let x = solve6(a, e)?;
                Some(
                    (0..n)
                        .map(|i| {
                            if free[i] {
                                (0..6).map(|r| jac[i][r] * x[r]).sum()
                            } else {
                                0.0
                            }
                        })
                        .collect(),
                )
            };
            let all = vec![true; n];
            let Some(mut dq) = step(&all) else {
                lambda *= 4.0;
                continue;
            };
            // A joint resting on a limit that the step pushes further out is taken out
            // of this step; clamping it instead made the solver stall on the limit.
            let free: Vec<bool> = (0..n)
                .map(|i| {
                    let j = &self.joints[i];
                    j.full_turn()
                        || !((q[i] <= j.min + 1e-12 && dq[i] < 0.0)
                            || (q[i] >= j.max - 1e-12 && dq[i] > 0.0))
                })
                .collect();
            if free.contains(&false) {
                match step(&free) {
                    Some(d) => dq = d,
                    None => {
                        lambda *= 4.0;
                        continue;
                    }
                }
            }
            let trial: Vec<f64> = (0..n).map(|i| self.joints[i].fit(q[i] + dq[i])).collect();
            let (e2, pe2, re2) = self.error(&trial, target);
            if pe2 + re2 < pe + re {
                q = trial;
                e = e2;
                pe = pe2;
                re = re2;
                lambda = (lambda * 0.5).max(1e-12);
            } else {
                lambda = (lambda * 4.0).min(1e3);
            }
        }
        (q, pe, re)
    }

    /// Inverse kinematics: joint values within the limits whose TCP pose is `target`,
    /// starting from `seed` and then from deterministic random starts.
    pub fn ik(&self, target: &Pose, seed: &[f64], o: &IkOptions) -> Result<Vec<f64>, KinError> {
        self.check(seed)?;
        let mut rng = Rng::new(o.seed);
        let mut best = (f64::INFINITY, f64::INFINITY);
        for attempt in 0..=o.restarts {
            let start: Vec<f64> = if attempt == 0 {
                seed.to_vec()
            } else {
                self.joints
                    .iter()
                    .map(|j| {
                        let (lo, hi) = if j.full_turn() {
                            (-PI, PI)
                        } else {
                            (j.min, j.max)
                        };
                        lo + (hi - lo) * rng.next_f64()
                    })
                    .collect()
            };
            let (q, pe, re) = self.solve_from(target, &start, o);
            if pe <= o.pos_tol && re <= o.rot_tol {
                return Ok(q);
            }
            if pe + re < best.0 + best.1 {
                best = (pe, re);
            }
        }
        Err(KinError::NoConvergence {
            pos_err: best.0,
            rot_err: best.1,
        })
    }
}

/// Solves a 6x6 system by Gaussian elimination with partial pivoting.
fn solve6(mut a: [[f64; 6]; 6], mut b: [f64; 6]) -> Option<[f64; 6]> {
    for col in 0..6 {
        let piv = (col..6).max_by(|&i, &j| a[i][col].abs().total_cmp(&a[j][col].abs()))?;
        if a[piv][col].abs() < 1e-300 {
            return None;
        }
        a.swap(col, piv);
        b.swap(col, piv);
        for r in col + 1..6 {
            let f = a[r][col] / a[col][col];
            for c in col..6 {
                a[r][c] -= f * a[col][c];
            }
            b[r] -= f * b[col];
        }
    }
    let mut x = [0.0; 6];
    for r in (0..6).rev() {
        let s: f64 = (r + 1..6).map(|c| a[r][c] * x[c]).sum();
        x[r] = (b[r] - s) / a[r][r];
    }
    Some(x)
}

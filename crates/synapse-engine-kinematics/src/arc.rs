//! Circular arc TCP motion through three points (start, via, end), trapezoidal timing
//! along the arc length, slerp orientation from the start to the target.

use libm::{acos, atan2, cos, sin};

use crate::arm::{Arm, IkOptions};
use crate::math::{
    add, cross, dot, mat_from_quat, norm, quat_from_mat, scale, slerp, sub, Pose, Quat, Vec3,
};
use crate::profile::Trapezoid;
use crate::KinError;

/// The circle through three points: centre, radius, in-plane axes and the angles.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Circle {
    /// Centre.
    pub centre: Vec3,
    /// Radius.
    pub radius: f64,
    u: Vec3,
    w: Vec3,
    /// Signed sweep from the start to the end through the via point (rad).
    pub sweep: f64,
}

impl Circle {
    /// The circle through `a`, `b`, `c` going from `a` through `b` to `c`.
    pub fn through(a: Vec3, b: Vec3, c: Vec3) -> Result<Self, KinError> {
        let ab = sub(b, a);
        let ac = sub(c, a);
        let n = cross(ab, ac);
        let nn = dot(n, n);
        if nn < 1e-18 {
            return Err(KinError::Unreachable(
                "the three arc points are on one line".into(),
            ));
        }
        // Centre from the standard formula for the circumcentre.
        let t1 = scale(cross(n, ab), dot(ac, ac));
        let t2 = scale(cross(ac, n), dot(ab, ab));
        let centre = add(a, scale(add(t1, t2), 1.0 / (2.0 * nn)));
        let ra = sub(a, centre);
        let radius = norm(ra);
        let u = scale(ra, 1.0 / radius);
        let nhat = scale(n, 1.0 / nn.sqrt());
        let w = cross(nhat, u);
        let angle = |p: Vec3| {
            let r = sub(p, centre);
            let mut x = atan2(dot(r, w), dot(r, u));
            if x < 0.0 {
                x += 2.0 * core::f64::consts::PI;
            }
            x
        };
        // With the normal a×b × a×c, the points go counter-clockwise: b comes before c.
        let sweep = angle(c);
        debug_assert!(angle(b) <= sweep + 1e-9);
        Ok(Self {
            centre,
            radius,
            u,
            w,
            sweep,
        })
    }

    /// The point at angle `phi` from the start.
    pub fn point(&self, phi: f64) -> Vec3 {
        add(
            self.centre,
            add(
                scale(self.u, self.radius * cos(phi)),
                scale(self.w, self.radius * sin(phi)),
            ),
        )
    }

    /// Arc length from the start to the end.
    pub fn length(&self) -> f64 {
        self.radius * self.sweep
    }
}

/// Circular arc motion of the TCP.
#[derive(Debug, Clone)]
pub struct Arc {
    arm: Arm,
    circle: Circle,
    q_start: Quat,
    q_end: Quat,
    profile: Trapezoid,
    last: Vec<f64>,
}

impl Arc {
    /// An arc from the TCP pose at `q0` through `via` to `target` (positions), with TCP
    /// speed and acceleration limits along the arc.
    pub fn new(
        arm: &Arm,
        q0: &[f64],
        via: Vec3,
        target: Pose,
        v_max: f64,
        a_max: f64,
    ) -> Result<Self, KinError> {
        let start = arm.fk(q0)?;
        let circle = Circle::through(start.pos, via, target.pos)?;
        Ok(Self {
            arm: arm.clone(),
            circle,
            q_start: quat_from_mat(&start.rot),
            q_end: quat_from_mat(&target.rot),
            profile: Trapezoid::new(circle.length(), v_max, a_max)?,
            last: q0.to_vec(),
        })
    }

    /// The circle of the motion.
    pub fn circle(&self) -> Circle {
        self.circle
    }

    /// Total time.
    pub fn duration(&self) -> f64 {
        self.profile.duration()
    }

    /// TCP pose at time `t`.
    pub fn pose_at(&self, t: f64) -> Pose {
        let s = if t >= self.duration() {
            1.0
        } else {
            self.profile.sample(t).0 / self.circle.length()
        };
        Pose {
            pos: self.circle.point(s * self.circle.sweep),
            rot: mat_from_quat(slerp(self.q_start, self.q_end, s)),
        }
    }

    /// Joint values at time `t`, solved from the previous sample. Call with increasing `t`.
    pub fn joints_at(&mut self, t: f64) -> Result<Vec<f64>, KinError> {
        let target = self.pose_at(t);
        let quick = IkOptions {
            restarts: 0,
            ..IkOptions::default()
        };
        let q = match self.arm.ik(&target, &self.last, &quick) {
            Ok(q) => q,
            Err(_) => self.arm.ik(&target, &self.last, &IkOptions::default())?,
        };
        self.last.clone_from(&q);
        Ok(q)
    }
}

/// Angle between two vectors (used by tests and callers that check arcs).
pub fn angle_between(a: Vec3, b: Vec3) -> f64 {
    acos((dot(a, b) / (norm(a) * norm(b))).clamp(-1.0, 1.0))
}

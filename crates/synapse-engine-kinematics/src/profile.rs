//! Trapezoidal velocity profile (triangular when the distance is short).

use libm::sqrt;

use crate::KinError;

/// Motion over `distance` from rest to rest within `v_max` and `a_max`.
///
/// ```
/// use synapse_engine_kinematics::Trapezoid;
/// let p = Trapezoid::new(1.0, 0.5, 1.0)?;
/// assert_eq!(p.duration(), 2.5);
/// assert_eq!(p.sample(p.duration()).0, 1.0);
/// # Ok::<(), synapse_engine_kinematics::KinError>(())
/// ```
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Trapezoid {
    distance: f64,
    accel: f64,
    v_peak: f64,
    t_acc: f64,
    t_cruise: f64,
}

impl Trapezoid {
    /// A profile; `distance >= 0`, limits positive and finite.
    pub fn new(distance: f64, v_max: f64, a_max: f64) -> Result<Self, KinError> {
        if !(v_max.is_finite() && v_max > 0.0 && a_max.is_finite() && a_max > 0.0) {
            return Err(KinError::BadLimits(format!(
                "v_max = {v_max}, a_max = {a_max}"
            )));
        }
        if !(distance.is_finite() && distance >= 0.0) {
            return Err(KinError::BadLimits(format!("distance = {distance}")));
        }
        let (v_peak, t_acc, t_cruise) = if distance >= v_max * v_max / a_max {
            (
                v_max,
                v_max / a_max,
                (distance - v_max * v_max / a_max) / v_max,
            )
        } else {
            let vp = sqrt(distance * a_max);
            (vp, vp / a_max, 0.0)
        };
        Ok(Self {
            distance,
            accel: a_max,
            v_peak,
            t_acc,
            t_cruise,
        })
    }

    /// Total time.
    pub fn duration(&self) -> f64 {
        2.0 * self.t_acc + self.t_cruise
    }

    /// Distance.
    pub fn distance(&self) -> f64 {
        self.distance
    }

    /// `(position, velocity, acceleration)` at time `t`; exactly the distance at and
    /// after the end.
    pub fn sample(&self, t: f64) -> (f64, f64, f64) {
        let total = self.duration();
        if t <= 0.0 || total == 0.0 {
            return (0.0, 0.0, 0.0);
        }
        if t >= total {
            return (self.distance, 0.0, 0.0);
        }
        if t < self.t_acc {
            (0.5 * self.accel * t * t, self.accel * t, self.accel)
        } else if t <= self.t_acc + self.t_cruise {
            let p = 0.5 * self.accel * self.t_acc * self.t_acc + self.v_peak * (t - self.t_acc);
            (p.min(self.distance), self.v_peak, 0.0)
        } else {
            let td = total - t;
            (
                (self.distance - 0.5 * self.accel * td * td).max(0.0),
                self.accel * td,
                -self.accel,
            )
        }
    }
}

//! Jerk-limited ("S-curve") rest-to-rest profile: seven phases of constant jerk.

use libm::sqrt;

use crate::KinError;

/// One phase of constant jerk.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Phase {
    t: f64,
    jerk: f64,
}

/// Motion over `distance` within `v_max`, `a_max` and `j_max`, starting and ending at rest
/// with zero acceleration.
///
/// ```
/// use synapse_engine_kinematics::SCurve;
/// let p = SCurve::new(1.0, 0.5, 1.0, 4.0)?;
/// assert_eq!(p.sample(p.duration()).0, 1.0);
/// # Ok::<(), synapse_engine_kinematics::KinError>(())
/// ```
#[derive(Debug, Clone, PartialEq)]
pub struct SCurve {
    distance: f64,
    phases: Vec<Phase>,
    /// Position, velocity and acceleration at the start of each phase.
    starts: Vec<(f64, f64, f64)>,
    duration: f64,
}

/// Accel phase for a peak speed `v`: (jerk time, total accel time).
fn accel_times(v: f64, a: f64, j: f64) -> (f64, f64) {
    if v * j >= a * a {
        let tj = a / j;
        (tj, v / a + tj)
    } else {
        let tj = sqrt(v / j);
        (tj, 2.0 * tj)
    }
}

impl SCurve {
    /// A profile; limits positive and finite, `distance >= 0`.
    pub fn new(distance: f64, v_max: f64, a_max: f64, j_max: f64) -> Result<Self, KinError> {
        for (n, v) in [("v_max", v_max), ("a_max", a_max), ("j_max", j_max)] {
            if !(v.is_finite() && v > 0.0) {
                return Err(KinError::BadLimits(format!("{n} = {v}")));
            }
        }
        if !(distance.is_finite() && distance >= 0.0) {
            return Err(KinError::BadLimits(format!("distance = {distance}")));
        }
        // Peak speed: v_max when the move is long enough, otherwise the largest speed
        // whose accel + decel distance (v * t_acc) fits (monotonic, bisection).
        let reach = |v: f64| v * accel_times(v, a_max, j_max).1;
        let v = if reach(v_max) <= distance {
            v_max
        } else {
            let (mut lo, mut hi) = (0.0, v_max);
            for _ in 0..200 {
                let mid = 0.5 * (lo + hi);
                if reach(mid) <= distance {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            lo
        };
        let (tj, ta) = accel_times(v, a_max, j_max);
        let tc = (ta - 2.0 * tj).max(0.0);
        let tv = if v > 0.0 {
            ((distance - reach(v)) / v).max(0.0)
        } else {
            0.0
        };
        let phases = vec![
            Phase { t: tj, jerk: j_max },
            Phase { t: tc, jerk: 0.0 },
            Phase {
                t: tj,
                jerk: -j_max,
            },
            Phase { t: tv, jerk: 0.0 },
            Phase {
                t: tj,
                jerk: -j_max,
            },
            Phase { t: tc, jerk: 0.0 },
            Phase { t: tj, jerk: j_max },
        ];
        let mut starts = Vec::with_capacity(phases.len());
        let (mut p, mut vel, mut acc) = (0.0, 0.0, 0.0);
        for ph in &phases {
            starts.push((p, vel, acc));
            let t = ph.t;
            p += vel * t + acc * t * t / 2.0 + ph.jerk * t * t * t / 6.0;
            vel += acc * t + ph.jerk * t * t / 2.0;
            acc += ph.jerk * t;
        }
        let duration = phases.iter().map(|p| p.t).sum();
        Ok(Self {
            distance,
            phases,
            starts,
            duration,
        })
    }

    /// Total time.
    pub fn duration(&self) -> f64 {
        self.duration
    }

    /// `(position, velocity, acceleration)` at time `t`; exactly the distance at the end.
    pub fn sample(&self, t: f64) -> (f64, f64, f64) {
        if t <= 0.0 || self.duration == 0.0 {
            return (0.0, 0.0, 0.0);
        }
        if t >= self.duration {
            return (self.distance, 0.0, 0.0);
        }
        let mut t0 = 0.0;
        for (ph, &(p, v, a)) in self.phases.iter().zip(&self.starts) {
            if t < t0 + ph.t {
                let dt = t - t0;
                let pos = p + v * dt + a * dt * dt / 2.0 + ph.jerk * dt * dt * dt / 6.0;
                let vel = v + a * dt + ph.jerk * dt * dt / 2.0;
                let acc = a + ph.jerk * dt;
                return (pos.clamp(0.0, self.distance), vel.max(0.0), acc);
            }
            t0 += ph.t;
        }
        (self.distance, 0.0, 0.0)
    }
}

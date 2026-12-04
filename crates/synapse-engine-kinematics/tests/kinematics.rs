//! F4 tests: requirements KIN-R1 to KIN-R7 (`.kiro/specs/synapse-engine/f4-kinematics.md`).

#![allow(clippy::unwrap_used, clippy::expect_used, missing_docs)]

use core::f64::consts::{FRAC_PI_2, PI};

use proptest::prelude::*;
use synapse_engine_kinematics::math::{dot, norm, scale, sub, Mat3, Pose};
use synapse_engine_kinematics::{
    Arm, Elbow, IkOptions, Joint, KinError, Linear, Ptp, Scara, ScaraPose, Trapezoid,
};

/// Generic 6-axis arm with a spherical wrist (round numbers, no vendor data).
fn six_axis() -> Arm {
    let d = PI / 180.0;
    Arm::new(vec![
        Joint::revolute(0.05, -FRAC_PI_2, 0.40).limits(-170.0 * d, 170.0 * d),
        Joint::revolute(0.44, 0.0, 0.0)
            .offset(-FRAC_PI_2)
            .limits(-90.0 * d, 150.0 * d),
        Joint::revolute(0.035, -FRAC_PI_2, 0.0).limits(-170.0 * d, 80.0 * d),
        Joint::revolute(0.0, FRAC_PI_2, 0.42).limits(-180.0 * d, 180.0 * d),
        Joint::revolute(0.0, -FRAC_PI_2, 0.0).limits(-125.0 * d, 125.0 * d),
        Joint::revolute(0.0, 0.0, 0.08).limits(-180.0 * d, 180.0 * d),
    ])
}

fn close(a: [f64; 3], b: [f64; 3], tol: f64) -> bool {
    norm(sub(a, b)) <= tol
}

/// Regressions (proptest cases, 2026-12-04): poses that converge slowly from far starts.
#[test]
fn six_axis_ik_hard_cases() {
    let arm = six_axis();
    let cases = [
        [
            0.5698934583506232,
            2.215960198094278,
            0.7068449673858248,
            2.1364090200096273,
            -1.0175579922465678,
            -0.7543385494638583,
        ],
        [
            0.0,
            -0.764526415233843,
            -2.375386098743462,
            0.0,
            -1.7977463894533985,
            2.101252104774487,
        ],
    ];
    for q in cases {
        let target = arm.fk(&q).unwrap();
        let sol = arm.ik(&target, &[0.0; 6], &IkOptions::default()).unwrap();
        let got = arm.fk(&sol).unwrap();
        assert!(close(got.pos, target.pos, 1e-6), "{q:?}");
        assert!(arm.within_limits(&sol));
    }
}

/// Regression (seen on 2026-12-04): `angle_to` used `acos`, which reads any angle below
/// about 2e-8 rad as 2e-8 or 0, so the IK could never meet its 1e-9 rad tolerance.
#[test]
fn tiny_rotation_angles_are_measured() {
    for a in [1e-12, 1e-10, 3e-9, 1e-7, 0.5, PI - 1e-6] {
        let got = Mat3::rot_x(0.3).angle_to(&Mat3::rot_x(0.3 + a));
        assert!((got - a).abs() <= 1e-15 + a * 1e-6, "{a:e}: got {got:e}");
    }
}

#[test]
fn planar_two_link_fk_matches_hand_values() {
    let arm = Arm::new(vec![
        Joint::revolute(1.0, 0.0, 0.0),
        Joint::revolute(0.5, 0.0, 0.0),
    ]);
    // q = (90°, -90°): first link along +y to (0, 1), second along +x to (0.5, 1).
    let p = arm.fk(&[FRAC_PI_2, -FRAC_PI_2]).unwrap().pos;
    assert!(close(p, [0.5, 1.0, 0.0], 1e-12), "{p:?}");
    assert_eq!(
        arm.fk(&[0.0]).unwrap_err(),
        KinError::JointCount {
            expected: 2,
            got: 1
        }
    );
}

#[test]
fn prismatic_joint_moves_along_z() {
    let arm = Arm::new(vec![Joint::prismatic(0.0, 0.0, 0.0)]);
    assert!(close(arm.fk(&[0.3]).unwrap().pos, [0.0, 0.0, 0.3], 1e-15));
}

#[test]
fn jacobian_matches_finite_differences() {
    let arm = six_axis();
    let q = [0.3, 0.2, -0.4, 0.5, 0.7, -0.2];
    let jac = arm.jacobian(&q).unwrap();
    let h = 1e-7;
    for i in 0..6 {
        let mut qh = q;
        qh[i] += h;
        let dp = scale(
            sub(arm.fk(&qh).unwrap().pos, arm.fk(&q).unwrap().pos),
            1.0 / h,
        );
        assert!(
            close(dp, [jac[i][0], jac[i][1], jac[i][2]], 1e-5),
            "joint {i}"
        );
    }
}

#[test]
fn unreachable_six_axis_target_does_not_converge() {
    let arm = six_axis();
    let target = Pose {
        rot: Mat3::identity(),
        pos: [5.0, 0.0, 0.0],
    };
    let o = IkOptions {
        restarts: 2,
        ..Default::default()
    };
    assert!(matches!(
        arm.ik(&target, &[0.0; 6], &o),
        Err(KinError::NoConvergence { .. })
    ));
}

#[test]
fn scara_out_of_reach_and_stroke() {
    let s = Scara::new(0.3, 0.25, 0.2, 0.15);
    let far = ScaraPose {
        x: 0.6,
        y: 0.0,
        z: 0.1,
        yaw: 0.0,
    };
    assert!(matches!(
        s.ik(far, Elbow::Left),
        Err(KinError::Unreachable(_))
    ));
    let low = ScaraPose {
        x: 0.4,
        y: 0.0,
        z: -0.5,
        yaw: 0.0,
    };
    assert!(matches!(
        s.ik(low, Elbow::Left),
        Err(KinError::Unreachable(_))
    ));
}

#[test]
fn trapezoid_short_move_is_triangular() {
    let p = Trapezoid::new(0.1, 1.0, 1.0).unwrap();
    // v_max is never reached: peak = sqrt(0.1) at t = sqrt(0.1).
    assert!((p.duration() - 2.0 * 0.1f64.sqrt()).abs() < 1e-12);
    assert!(Trapezoid::new(1.0, 0.0, 1.0).is_err());
    assert!(Trapezoid::new(-1.0, 1.0, 1.0).is_err());
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(48))]

    /// KIN-R2 (F4 acceptance) and KIN-R4: FK(IK(p)) ≈ p, solution within limits.
    #[test]
    fn six_axis_fk_of_ik_is_the_target(
        q1 in -2.8f64..2.8, q2 in -1.3f64..2.4, q3 in -2.5f64..1.2,
        q4 in -3.0f64..3.0, q5 in prop_oneof![-2.0f64..-0.3, 0.3f64..2.0], q6 in -3.0f64..3.0,
    ) {
        let arm = six_axis();
        let q = [q1, q2, q3, q4, q5, q6];
        let target = arm.fk(&q).unwrap();
        let sol = arm.ik(&target, &[0.0; 6], &IkOptions::default()).unwrap();
        let got = arm.fk(&sol).unwrap();
        prop_assert!(close(got.pos, target.pos, 1e-6), "{:?} vs {:?}", got.pos, target.pos);
        prop_assert!(got.rot.angle_to(&target.rot) <= 1e-6);
        prop_assert!(arm.within_limits(&sol));
    }

    /// KIN-R3: analytic SCARA, both elbows.
    #[test]
    fn scara_fk_of_ik_is_the_target(
        t1 in -3.0f64..3.0, t2 in prop_oneof![-2.8f64..-0.05, 0.05f64..2.8],
        d3 in 0.0f64..0.15, t4 in -3.0f64..3.0, left in any::<bool>(),
    ) {
        let s = Scara::new(0.3, 0.25, 0.2, 0.15);
        let p = s.fk([t1, t2, d3, t4]);
        let elbow = if left { Elbow::Left } else { Elbow::Right };
        let q = s.ik(p, elbow).unwrap();
        let back = s.fk(q);
        prop_assert!((back.x - p.x).abs() < 1e-9 && (back.y - p.y).abs() < 1e-9);
        prop_assert!((back.z - p.z).abs() < 1e-12);
        let dyaw = (back.yaw - p.yaw).abs();
        prop_assert!(dyaw < 1e-9 || (dyaw - 2.0 * PI).abs() < 1e-9);
    }

    /// KIN-R5: ends exactly at the distance, never above the limits, monotonic.
    #[test]
    fn trapezoid_respects_limits(d in 0.0f64..10.0, v in 0.01f64..5.0, a in 0.01f64..20.0) {
        let p = Trapezoid::new(d, v, a).unwrap();
        prop_assert_eq!(p.sample(p.duration()).0, d);
        let mut last = 0.0;
        for i in 0..=200 {
            let t = p.duration() * f64::from(i) / 200.0;
            let (x, vel, acc) = p.sample(t);
            prop_assert!(x + 1e-12 >= last);
            prop_assert!(vel <= v * (1.0 + 1e-12) && acc.abs() <= a * (1.0 + 1e-12));
            last = x;
        }
    }

    /// KIN-R6: joints finish together and never exceed their own speed.
    #[test]
    fn ptp_is_synchronised(
        from in prop::collection::vec(-3.0f64..3.0, 4),
        to in prop::collection::vec(-3.0f64..3.0, 4),
        vmax in prop::collection::vec(0.1f64..4.0, 4),
    ) {
        let amax = vec![2.0; 4];
        let m = Ptp::new(&from, &to, &vmax, &amax).unwrap();
        prop_assert_eq!(m.sample(m.duration()), to.clone());
        for i in 0..=100 {
            let t = m.duration() * f64::from(i) / 100.0;
            for (j, v) in m.velocity(t).iter().enumerate() {
                prop_assert!(v.abs() <= vmax[j] * (1.0 + 1e-9));
            }
        }
    }

    /// KIN-R7: every sample of a linear move is on the segment, and the joints reach it.
    #[test]
    fn linear_motion_stays_on_the_line(dx in -0.15f64..0.15, dy in -0.15f64..0.15, dz in -0.1f64..0.1) {
        let arm = six_axis();
        let q0 = [0.2, 0.3, -0.3, 0.1, 0.8, 0.0];
        let start = arm.fk(&q0).unwrap();
        let target = Pose { rot: start.rot, pos: [start.pos[0] + dx, start.pos[1] + dy, start.pos[2] + dz] };
        // Only lines whose end is reachable within the joint limits.
        prop_assume!(arm.ik(&target, &q0, &IkOptions::default()).is_ok());
        let mut m = Linear::new(&arm, &q0, target, 0.25, 1.0).unwrap();
        let dir = sub(target.pos, start.pos);
        let len = norm(dir);
        for i in 0..=20 {
            let t = m.duration() * f64::from(i) / 20.0;
            let p = m.pose_at(t).pos;
            let rel = sub(p, start.pos);
            if len > 1e-12 {
                let along = dot(rel, dir) / len;
                let off = norm(sub(rel, scale(dir, along / len)));
                prop_assert!(off <= 1e-6 && along >= -1e-9 && along <= len + 1e-9);
            }
            let q = m.joints_at(t).unwrap();
            prop_assert!(close(arm.fk(&q).unwrap().pos, p, 1e-6));
        }
    }
}

mod f43 {
    use super::*;
    use synapse_engine_kinematics::{Arc, Circle, SCurve};

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(48))]

        /// S-curve: ends exactly at the distance, monotonic, never above v, a, and jerk limits.
        #[test]
        fn scurve_respects_limits(d in 0.0f64..5.0, v in 0.05f64..3.0, a in 0.1f64..10.0, j in 0.5f64..80.0) {
            let p = SCurve::new(d, v, a, j).unwrap();
            prop_assert_eq!(p.sample(p.duration()).0, d);
            let n = 400;
            let dt = p.duration() / f64::from(n);
            let mut last = (0.0, 0.0, 0.0);
            for i in 0..=n {
                let s = p.sample(dt * f64::from(i));
                prop_assert!(s.0 + 1e-9 >= last.0);
                prop_assert!(s.1 <= v * (1.0 + 1e-6) + 1e-9);
                prop_assert!(s.2.abs() <= a * (1.0 + 1e-6) + 1e-9);
                if i > 0 && dt > 0.0 {
                    prop_assert!((s.2 - last.2).abs() / dt <= j * (1.0 + 1e-6) + 1e-6);
                }
                last = s;
            }
        }

        /// Arc: the circle passes through the three points; every sample is on it.
        #[test]
        fn circle_through_three_points(ax in -1.0f64..1.0, ay in -1.0f64..1.0, bx in -1.0f64..1.0, by in -1.0f64..1.0, cx in -1.0f64..1.0, cy in -1.0f64..1.0, z in -0.5f64..0.5) {
            let (a, b, c) = ([ax, ay, z], [bx, by, z + 0.1 * bx], [cx, cy, z - 0.1 * cy]);
            let area = norm(synapse_engine_kinematics::math::cross(sub(b, a), sub(c, a)));
            prop_assume!(area > 1e-3);
            let k = Circle::through(a, b, c).unwrap();
            for p in [a, b, c] {
                prop_assert!((norm(sub(p, k.centre)) - k.radius).abs() < 1e-9);
            }
            prop_assert!(close(k.point(k.sweep), c, 1e-9));
            prop_assert!(close(k.point(0.0), a, 1e-12));
        }
    }

    #[test]
    fn scurve_short_move_and_bad_limits() {
        let p = SCurve::new(0.001, 1.0, 1.0, 1.0).unwrap();
        assert!(p.duration() > 0.0);
        assert_eq!(p.sample(p.duration()).0, 0.001);
        assert!(SCurve::new(1.0, 1.0, 1.0, 0.0).is_err());
        assert!(Circle::through([0.0; 3], [1.0, 0.0, 0.0], [2.0, 0.0, 0.0]).is_err());
    }

    #[test]
    fn arm_follows_an_arc() {
        let arm = six_axis();
        let q0 = [0.2, 0.3, -0.3, 0.1, 0.8, 0.0];
        let s = arm.fk(&q0).unwrap();
        let via = [s.pos[0] + 0.05, s.pos[1] + 0.05, s.pos[2]];
        let end = Pose {
            rot: s.rot,
            pos: [s.pos[0] + 0.1, s.pos[1], s.pos[2]],
        };
        let mut m = Arc::new(&arm, &q0, via, end, 0.2, 1.0).unwrap();
        let k = m.circle();
        for i in 0..=20 {
            let t = m.duration() * f64::from(i) / 20.0;
            let p = m.pose_at(t).pos;
            assert!((norm(sub(p, k.centre)) - k.radius).abs() < 1e-9);
            let q = m.joints_at(t).unwrap();
            assert!(close(arm.fk(&q).unwrap().pos, p, 1e-6));
        }
        assert!(close(m.pose_at(m.duration()).pos, end.pos, 1e-9));
    }
}

/// KIN-R2 over a fixed sample: every one of 500 seeded reachable poses is solved (the
/// proptest above draws new poses on every run; this one never changes).
#[test]
fn six_axis_ik_solves_a_seeded_sample() {
    let arm = six_axis();
    let mut rng = synapse_engine_core::Rng::new(7);
    let mut r = |lo: f64, hi: f64| lo + (hi - lo) * rng.next_f64();
    for _ in 0..500 {
        let q1 = r(-2.8, 2.8);
        let q2 = r(-1.3, 2.4);
        let q3 = r(-2.5, 1.2);
        let q4 = r(-3.0, 3.0);
        let q5 = if r(0.0, 1.0) < 0.5 {
            r(-2.0, -0.3)
        } else {
            r(0.3, 2.0)
        };
        let q6 = r(-3.0, 3.0);
        let q = [q1, q2, q3, q4, q5, q6];
        let target = arm.fk(&q).unwrap();
        let sol = arm.ik(&target, &[0.0; 6], &IkOptions::default());
        assert!(sol.is_ok(), "{q:?}: {sol:?}");
    }
}

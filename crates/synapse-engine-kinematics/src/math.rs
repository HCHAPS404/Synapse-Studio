//! Small fixed-size linear algebra: vectors, rotations, poses, quaternions.

use libm::{acos, atan2, cos, sin, sqrt};

/// A 3-vector (metres or radians).
pub type Vec3 = [f64; 3];

/// `a + b`.
pub fn add(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

/// `a - b`.
pub fn sub(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

/// `k * a`.
pub fn scale(a: Vec3, k: f64) -> Vec3 {
    [a[0] * k, a[1] * k, a[2] * k]
}

/// Dot product.
pub fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// Cross product.
pub fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

/// Euclidean norm.
pub fn norm(a: Vec3) -> f64 {
    sqrt(dot(a, a))
}

/// Wraps an angle to `(-pi, pi]`.
pub fn wrap(a: f64) -> f64 {
    let tau = 2.0 * core::f64::consts::PI;
    let mut x = a % tau;
    if x <= -core::f64::consts::PI {
        x += tau;
    } else if x > core::f64::consts::PI {
        x -= tau;
    }
    x
}

/// A 3x3 matrix in row-major order (a rotation in this crate).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Mat3(pub [[f64; 3]; 3]);

impl Mat3 {
    /// Identity.
    pub fn identity() -> Self {
        Mat3([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]])
    }

    /// Rotation about x.
    pub fn rot_x(a: f64) -> Self {
        let (s, c) = (sin(a), cos(a));
        Mat3([[1.0, 0.0, 0.0], [0.0, c, -s], [0.0, s, c]])
    }

    /// Rotation about y.
    pub fn rot_y(a: f64) -> Self {
        let (s, c) = (sin(a), cos(a));
        Mat3([[c, 0.0, s], [0.0, 1.0, 0.0], [-s, 0.0, c]])
    }

    /// Rotation about z.
    pub fn rot_z(a: f64) -> Self {
        let (s, c) = (sin(a), cos(a));
        Mat3([[c, -s, 0.0], [s, c, 0.0], [0.0, 0.0, 1.0]])
    }

    /// `self * b`.
    pub fn mul(&self, b: &Mat3) -> Mat3 {
        let a = &self.0;
        let b = &b.0;
        let mut r = [[0.0; 3]; 3];
        for (i, row) in r.iter_mut().enumerate() {
            for (j, cell) in row.iter_mut().enumerate() {
                *cell = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
            }
        }
        Mat3(r)
    }

    /// `self * v`.
    pub fn apply(&self, v: Vec3) -> Vec3 {
        let a = &self.0;
        [dot(a[0], v), dot(a[1], v), dot(a[2], v)]
    }

    /// Transpose (the inverse of a rotation).
    pub fn transpose(&self) -> Mat3 {
        let a = &self.0;
        Mat3([
            [a[0][0], a[1][0], a[2][0]],
            [a[0][1], a[1][1], a[2][1]],
            [a[0][2], a[1][2], a[2][2]],
        ])
    }

    /// Column `j`.
    pub fn col(&self, j: usize) -> Vec3 {
        [self.0[0][j], self.0[1][j], self.0[2][j]]
    }

    /// Angle of the rotation that takes `self` to `other`, in `[0, pi]`.
    pub fn angle_to(&self, other: &Mat3) -> f64 {
        let r = other.mul(&self.transpose()).0;
        // atan2(sin, cos) instead of acos(cos): acos cannot resolve angles below about
        // 2e-8 rad (its slope is infinite at 1), which stalled the IK tolerance check.
        let c = (r[0][0] + r[1][1] + r[2][2] - 1.0) * 0.5;
        let v = [r[2][1] - r[1][2], r[0][2] - r[2][0], r[1][0] - r[0][1]];
        let s = 0.5 * norm(v);
        atan2(s, c)
    }

    /// Rotation vector (axis times angle) that takes `self` to `other`, in the base
    /// frame: the log map of `other * self^T`.
    pub fn error_to(&self, other: &Mat3) -> Vec3 {
        let r = other.mul(&self.transpose()).0;
        let v = [r[2][1] - r[1][2], r[0][2] - r[2][0], r[1][0] - r[0][1]];
        let angle = self.angle_to(other);
        let s = sin(angle);
        if angle < 1e-9 {
            scale(v, 0.5)
        } else if s > 1e-6 {
            scale(v, angle / (2.0 * s))
        } else {
            // Near pi: the vee part vanishes; use the column form, which still points
            // toward the target and is zero only at the target.
            let mut e = [0.0; 3];
            for j in 0..3 {
                e = add(e, cross(self.col(j), other.col(j)));
            }
            scale(e, 0.5)
        }
    }
}

/// A rigid transform: rotation then translation.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Pose {
    /// Orientation.
    pub rot: Mat3,
    /// Position in metres.
    pub pos: Vec3,
}

impl Pose {
    /// Identity.
    pub fn identity() -> Self {
        Pose {
            rot: Mat3::identity(),
            pos: [0.0; 3],
        }
    }

    /// `self ∘ other` (apply `other` first, in `self`'s frame).
    pub fn compose(&self, other: &Pose) -> Pose {
        Pose {
            rot: self.rot.mul(&other.rot),
            pos: add(self.rot.apply(other.pos), self.pos),
        }
    }
}

/// A unit quaternion `[x, y, z, w]`.
pub type Quat = [f64; 4];

/// Quaternion of a rotation matrix (Shepperd's method).
pub fn quat_from_mat(m: &Mat3) -> Quat {
    let r = &m.0;
    let tr = r[0][0] + r[1][1] + r[2][2];
    let q = if tr > 0.0 {
        let s = sqrt(tr + 1.0) * 2.0;
        [
            (r[2][1] - r[1][2]) / s,
            (r[0][2] - r[2][0]) / s,
            (r[1][0] - r[0][1]) / s,
            0.25 * s,
        ]
    } else if r[0][0] > r[1][1] && r[0][0] > r[2][2] {
        let s = sqrt(1.0 + r[0][0] - r[1][1] - r[2][2]) * 2.0;
        [
            0.25 * s,
            (r[0][1] + r[1][0]) / s,
            (r[0][2] + r[2][0]) / s,
            (r[2][1] - r[1][2]) / s,
        ]
    } else if r[1][1] > r[2][2] {
        let s = sqrt(1.0 + r[1][1] - r[0][0] - r[2][2]) * 2.0;
        [
            (r[0][1] + r[1][0]) / s,
            0.25 * s,
            (r[1][2] + r[2][1]) / s,
            (r[0][2] - r[2][0]) / s,
        ]
    } else {
        let s = sqrt(1.0 + r[2][2] - r[0][0] - r[1][1]) * 2.0;
        [
            (r[0][2] + r[2][0]) / s,
            (r[1][2] + r[2][1]) / s,
            0.25 * s,
            (r[1][0] - r[0][1]) / s,
        ]
    };
    normalize4(q)
}

fn normalize4(q: Quat) -> Quat {
    let n = sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
    [q[0] / n, q[1] / n, q[2] / n, q[3] / n]
}

/// Rotation matrix of a unit quaternion.
pub fn mat_from_quat(q: Quat) -> Mat3 {
    let [x, y, z, w] = normalize4(q);
    Mat3([
        [
            1.0 - 2.0 * (y * y + z * z),
            2.0 * (x * y - z * w),
            2.0 * (x * z + y * w),
        ],
        [
            2.0 * (x * y + z * w),
            1.0 - 2.0 * (x * x + z * z),
            2.0 * (y * z - x * w),
        ],
        [
            2.0 * (x * z - y * w),
            2.0 * (y * z + x * w),
            1.0 - 2.0 * (x * x + y * y),
        ],
    ])
}

/// Spherical linear interpolation along the shorter arc, `s` in `[0, 1]`.
pub fn slerp(a: Quat, b: Quat, s: f64) -> Quat {
    let mut d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    let mut b = b;
    if d < 0.0 {
        d = -d;
        b = [-b[0], -b[1], -b[2], -b[3]];
    }
    if d > 0.9995 {
        let q = [
            a[0] + s * (b[0] - a[0]),
            a[1] + s * (b[1] - a[1]),
            a[2] + s * (b[2] - a[2]),
            a[3] + s * (b[3] - a[3]),
        ];
        return normalize4(q);
    }
    let th = acos(d.clamp(-1.0, 1.0));
    let st = sin(th);
    let ka = sin((1.0 - s) * th) / st;
    let kb = sin(s * th) / st;
    normalize4([
        ka * a[0] + kb * b[0],
        ka * a[1] + kb * b[1],
        ka * a[2] + kb * b[2],
        ka * a[3] + kb * b[3],
    ])
}

/// `atan2` from `libm` (re-exported so callers stay portable).
pub fn atan2p(y: f64, x: f64) -> f64 {
    atan2(y, x)
}

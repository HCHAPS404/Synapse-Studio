//! Scene data stored as kernel components, so snapshots and the state hash cover it.

use synapse_engine_core::{Component, StateHasher};

use crate::scene::{Axis, IndicatorDecl, MotionDecl, Shape, SpinDecl, TransformDecl, VisualDecl};

/// Signal-driven turn of an entity about one axis.
#[derive(Debug, Clone, PartialEq)]
pub struct Spin(pub SpinDecl);

impl Component for Spin {
    const NAME: &'static str = "spin";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_str(&self.0.signal);
        h.write_u8(match self.0.axis {
            Axis::X => 0,
            Axis::Y => 1,
            Axis::Z => 2,
        });
        h.write_f64(self.0.scale);
    }
}

/// Signal-driven movement of an entity along one axis.
#[derive(Debug, Clone, PartialEq)]
pub struct Motion(pub MotionDecl);

impl Component for Motion {
    const NAME: &'static str = "motion";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_str(&self.0.signal);
        h.write_u8(match self.0.axis {
            Axis::X => 0,
            Axis::Y => 1,
            Axis::Z => 2,
        });
        h.write_f64(self.0.scale);
    }
}

/// The scene id and display name of an entity.
#[derive(Debug, Clone, PartialEq)]
pub struct SceneId {
    /// Id from the scene file.
    pub id: String,
    /// Display name.
    pub name: String,
}

impl Component for SceneId {
    const NAME: &'static str = "scene_id";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_str(&self.id);
        h.write_str(&self.name);
    }
}

/// Placement of an entity.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Transform(pub TransformDecl);

impl Component for Transform {
    const NAME: &'static str = "transform";
    fn hash_into(&self, h: &mut StateHasher) {
        for v in self
            .0
            .position
            .iter()
            .chain(&self.0.rotation)
            .chain(&self.0.scale)
        {
            h.write_f64(*v);
        }
    }
}

/// Shape and colour of an entity.
#[derive(Debug, Clone, PartialEq)]
pub struct Visual(pub VisualDecl);

impl Component for Visual {
    const NAME: &'static str = "visual";
    fn hash_into(&self, h: &mut StateHasher) {
        match self.0.shape {
            Shape::Box { size } => {
                h.write_u8(0);
                size.iter().for_each(|v| h.write_f64(*v));
            }
            Shape::Cylinder { radius, height } => {
                h.write_u8(1);
                h.write_f64(radius);
                h.write_f64(height);
            }
            Shape::Sphere { radius } => {
                h.write_u8(2);
                h.write_f64(radius);
            }
        }
        h.write_str(&self.0.color);
    }
}

/// Signal-driven colour of an entity.
#[derive(Debug, Clone, PartialEq)]
pub struct Indicator(pub IndicatorDecl);

impl Component for Indicator {
    const NAME: &'static str = "indicator";
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_str(&self.0.signal);
        h.write_str(&self.0.on_color);
        h.write_str(&self.0.off_color);
    }
}

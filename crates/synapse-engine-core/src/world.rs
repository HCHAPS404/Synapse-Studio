//! Entities and typed component stores with deterministic iteration.

use std::any::{Any, TypeId};
use std::collections::{BTreeMap, BTreeSet};

use crate::error::EngineError;
use crate::hash::StateHasher;

/// An entity id. Ids are allocated in increasing order and never reused in a run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Entity(u32);

impl Entity {
    /// The numeric id.
    pub fn id(self) -> u32 {
        self.0
    }
}

/// Data attached to entities. The name must be stable across builds: it orders the
/// stores in the state hash and will name the component in `.scene.json` (F2).
///
/// ```
/// use synapse_engine_core::{Component, StateHasher};
/// #[derive(Clone)]
/// struct Position { x: f64 }
/// impl Component for Position {
///     const NAME: &'static str = "position";
///     fn hash_into(&self, h: &mut StateHasher) { h.write_f64(self.x); }
/// }
/// ```
pub trait Component: Clone + 'static {
    /// Stable, unique name of the component type.
    const NAME: &'static str;
    /// Feeds every field that is part of the simulation state.
    fn hash_into(&self, h: &mut StateHasher);
}

/// Type-erased store, so the world can clone and hash every store.
trait Store {
    fn name(&self) -> &'static str;
    fn clone_box(&self) -> Box<dyn Store>;
    fn remove_entity(&mut self, e: Entity);
    fn hash_into(&self, h: &mut StateHasher);
    fn as_any(&self) -> &dyn Any;
    fn as_any_mut(&mut self) -> &mut dyn Any;
}

struct TypedStore<T: Component> {
    items: BTreeMap<Entity, T>,
}

impl<T: Component> Store for TypedStore<T> {
    fn name(&self) -> &'static str {
        T::NAME
    }
    fn clone_box(&self) -> Box<dyn Store> {
        Box::new(TypedStore {
            items: self.items.clone(),
        })
    }
    fn remove_entity(&mut self, e: Entity) {
        self.items.remove(&e);
    }
    fn hash_into(&self, h: &mut StateHasher) {
        h.write_str(T::NAME);
        h.write_u64(self.items.len() as u64);
        for (e, c) in &self.items {
            h.write_u32(e.0);
            c.hash_into(h);
        }
    }
    fn as_any(&self) -> &dyn Any {
        self
    }
    fn as_any_mut(&mut self) -> &mut dyn Any {
        self
    }
}

/// Entities and their components.
///
/// ```
/// use synapse_engine_core::{Component, StateHasher, World};
/// #[derive(Clone, Debug, PartialEq)]
/// struct Mass(f64);
/// impl Component for Mass {
///     const NAME: &'static str = "mass";
///     fn hash_into(&self, h: &mut StateHasher) { h.write_f64(self.0); }
/// }
/// let mut w = World::new();
/// w.register::<Mass>()?;
/// let e = w.spawn();
/// assert!(w.insert(e, Mass(2.0)));
/// assert_eq!(w.get::<Mass>(e), Some(&Mass(2.0)));
/// # Ok::<(), synapse_engine_core::EngineError>(())
/// ```
pub struct World {
    next: u32,
    alive: BTreeSet<Entity>,
    /// Stores in registration order (the order of the state hash).
    stores: Vec<Box<dyn Store>>,
    /// Lookup only; never iterated, so `TypeId` order does not matter.
    by_type: BTreeMap<TypeId, usize>,
    by_name: BTreeMap<&'static str, TypeId>,
}

impl Clone for World {
    fn clone(&self) -> Self {
        Self {
            next: self.next,
            alive: self.alive.clone(),
            stores: self.stores.iter().map(|s| s.clone_box()).collect(),
            by_type: self.by_type.clone(),
            by_name: self.by_name.clone(),
        }
    }
}

impl Default for World {
    fn default() -> Self {
        Self::new()
    }
}

impl World {
    /// An empty world.
    pub fn new() -> Self {
        Self {
            next: 0,
            alive: BTreeSet::new(),
            stores: Vec::new(),
            by_type: BTreeMap::new(),
            by_name: BTreeMap::new(),
        }
    }

    /// Registers a component type. Registering the same type again does nothing;
    /// another type with the same name is `NE1201`.
    pub fn register<T: Component>(&mut self) -> Result<(), EngineError> {
        let id = TypeId::of::<T>();
        match self.by_name.get(T::NAME) {
            Some(&existing) if existing == id => return Ok(()),
            Some(_) => {
                return Err(EngineError::Config(format!(
                    "two component types are named `{}`",
                    T::NAME
                )))
            }
            None => {}
        }
        self.by_name.insert(T::NAME, id);
        self.by_type.insert(id, self.stores.len());
        self.stores.push(Box::new(TypedStore::<T> {
            items: BTreeMap::new(),
        }));
        Ok(())
    }

    /// A new entity with the next id.
    pub fn spawn(&mut self) -> Entity {
        let e = Entity(self.next);
        self.next += 1;
        self.alive.insert(e);
        e
    }

    /// Removes an entity and all its components. `false` when it was not alive.
    pub fn despawn(&mut self, e: Entity) -> bool {
        if !self.alive.remove(&e) {
            return false;
        }
        for s in &mut self.stores {
            s.remove_entity(e);
        }
        true
    }

    /// Whether the entity exists.
    pub fn is_alive(&self, e: Entity) -> bool {
        self.alive.contains(&e)
    }

    /// Live entities in id order.
    pub fn entities(&self) -> impl Iterator<Item = Entity> + '_ {
        self.alive.iter().copied()
    }

    fn store<T: Component>(&self) -> Option<&TypedStore<T>> {
        let i = *self.by_type.get(&TypeId::of::<T>())?;
        self.stores.get(i)?.as_any().downcast_ref()
    }

    fn store_mut<T: Component>(&mut self) -> Option<&mut TypedStore<T>> {
        let i = *self.by_type.get(&TypeId::of::<T>())?;
        self.stores.get_mut(i)?.as_any_mut().downcast_mut()
    }

    /// Attaches or replaces a component. `false` when the entity is not alive or the
    /// type is not registered.
    pub fn insert<T: Component>(&mut self, e: Entity, c: T) -> bool {
        if !self.alive.contains(&e) {
            return false;
        }
        match self.store_mut::<T>() {
            Some(s) => {
                s.items.insert(e, c);
                true
            }
            None => false,
        }
    }

    /// The component of an entity.
    pub fn get<T: Component>(&self, e: Entity) -> Option<&T> {
        self.store::<T>()?.items.get(&e)
    }

    /// The component of an entity, mutable.
    pub fn get_mut<T: Component>(&mut self, e: Entity) -> Option<&mut T> {
        self.store_mut::<T>()?.items.get_mut(&e)
    }

    /// Detaches a component and returns it.
    pub fn remove<T: Component>(&mut self, e: Entity) -> Option<T> {
        self.store_mut::<T>()?.items.remove(&e)
    }

    /// Every component of type `T`, in entity id order.
    pub fn iter<T: Component>(&self) -> impl Iterator<Item = (Entity, &T)> + '_ {
        self.store::<T>()
            .into_iter()
            .flat_map(|s| s.items.iter().map(|(e, c)| (*e, c)))
    }

    /// Every component of type `T`, mutable, in entity id order.
    pub fn iter_mut<T: Component>(&mut self) -> impl Iterator<Item = (Entity, &mut T)> + '_ {
        self.store_mut::<T>()
            .into_iter()
            .flat_map(|s| s.items.iter_mut().map(|(e, c)| (*e, c)))
    }

    /// Feeds the whole world to a state hasher (ids, then stores in registration order).
    pub fn hash_into(&self, h: &mut StateHasher) {
        h.write_u32(self.next);
        h.write_u64(self.alive.len() as u64);
        for e in &self.alive {
            h.write_u32(e.0);
        }
        h.write_u64(self.stores.len() as u64);
        for s in &self.stores {
            h.write_str(s.name());
            s.hash_into(h);
        }
    }
}

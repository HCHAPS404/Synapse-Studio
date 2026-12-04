# Design: Synapse Engine kernel (F1)

Crate `crates/synapse-engine-core`, library only, `#![forbid(unsafe_code)]`, depends on
`thiserror`. Every module is pure Rust with no I/O so the same code runs natively and
in `wasm32-unknown-unknown`.

## Modules

| Module | Contents |
|---|---|
| `time` | `Clock { dt_ns, step }`, `t_ns()`, step boundaries |
| `world` | `Entity(u32)`, `World` (entities, typed component stores, resources none) |
| `component` | `Component` trait (`Clone + 'static` + `hash_into`), type-erased `Store` |
| `hash` | `StateHasher`: FNV-1a 64 over a canonical byte stream (no `std` hasher, which is randomly seeded) |
| `rng` | `Rng`: SplitMix64, seeded, `next_u64`, `next_f64` in `[0, 1)` |
| `signal` | `Value { Bool, Int(i64), Real(f64) }`, `SignalBus` (current + staged, both `BTreeMap<String, Value>`), trace |
| `device` | `VirtualDevice` trait and the input/output mapping |
| `engine` | `Engine`: clock, world, bus, systems, devices, input journal, snapshot ring, `step`, `run_until`, `rewind_to`, `state_hash` |
| `error` | `EngineError` with `NE1201`–`NE1204` |

## Step order (fixed)

For step `s` covering `[t0, t1)` with `t0 = s * dt`, `t1 = t0 + dt`:

1. Apply every journaled input with `t_ns <= t0` not yet applied, in journal order
   (time, then insertion sequence). They are written to the **current** bus directly,
   so systems in this step see them.
2. Feed devices: for each device in registration order, for each mapped input, call
   `set_input(port, value)` with the current bus value (only when it changed since the
   last feed, so devices see edges, not levels every step).
3. Run systems in registration order with `StepCtx { world: &mut World, bus reads from
   current, bus writes to staged, rng, t0, dt }`.
4. Advance devices: `step_to(t1)`; `drain_outputs()` writes to the staged bus.
5. Commit: staged values replace current ones; every value that differs from the
   previous current value is appended to the trace as `(t1, name, value)`; staged is
   cleared.
6. `step += 1`; when `step % snapshot_every == 0`, push a snapshot.

A snapshot is also taken at step 0 when the engine starts, so rewind to any kept step
works.

## Determinism rules

- Ordered containers only (`BTreeMap`, `Vec`) where order reaches output or the hash.
- Component stores are kept in a `Vec` in **registration order** with a `BTreeMap<&str,
  usize>` from the component's stable name; lookup by `TypeId` uses a `BTreeMap<TypeId,
  usize>` that is never iterated.
- The hash covers: `dt_ns`, `step`, RNG state, next entity id, the live entity set,
  each store (name, then `(entity, component bytes)` in id order), the current bus
  (name, type tag, value bits). Reals hash `to_bits()`; `-0.0` and `0.0` differ, which
  is correct for bit-exact replay.
- Systems are `&self`; any system that needs memory stores it in a component on a
  dedicated entity, so snapshots cover it.

## Snapshots and rewind

`Snapshot { clock, world, bus, rng, devices: Vec<Box<dyn VirtualDevice>>, applied_inputs,
trace_len }`. `World` is `Clone` because every store clones itself through the
`Store` trait (`clone_box`). Ring of `snapshot_capacity` entries (default 64) every
`snapshot_every` steps (default 100), i.e. 6.4 s of history at 1 ms.

`rewind_to(k)`: find the newest snapshot with `step <= k`; none means `NE1203`.
Restore it, truncate the trace to `trace_len`, mark later journal entries unapplied,
drop newer snapshots, then step to `k`. The input journal is kept, so stepping forward
again replays the same inputs (ENG-2). To branch history (try a different input after
a rewind), call `clear_pending_inputs()`, which drops every input not applied yet, then
inject. `inject` clamps a time in the past to the current time, so the journal stays
sorted and the applied inputs are always a prefix of it.

Setup (`register_component`, `add_system`, `add_device`, `world_mut`) is only allowed
before the first step (`NE1201` after): a change from outside the step loop would not
be in the journal, so rewind could not replay it.

Devices: `VirtualDevice::boxed_clone(&self) -> Option<Box<dyn VirtualDevice>>`. If any
device returns `None`, snapshots are still taken for the world but `rewind_to` fails
with `NE1204` naming the device.

## Public API sketch

```rust
let mut eng = Engine::new(EngineConfig { dt_ns: 1_000_000, seed: 7, ..Default::default() })?;
eng.register_component::<Position>()?;
eng.add_system(Box::new(Gravity));
eng.add_device(Box::new(blinker), DeviceMap::new().output("led", "uno.d13"))?;
eng.inject(5_000_000, "start", Value::Bool(true))?;
eng.run_until(1_000_000_000)?;
let h = eng.state_hash();
eng.rewind_to(200)?;
eng.run_until(1_000_000_000)?;
assert_eq!(h, eng.state_hash());
```

## Error codes (`docs/errors/engine.md`)

| Code | Meaning |
|---|---|
| NE1201 | invalid engine configuration (step size 0, snapshot interval or capacity 0) |
| NE1202 | signal written with a type other than its first type |
| NE1203 | rewind target outside the kept history (or in the future) |
| NE1204 | rewind needs a device that cannot be snapshotted |

## Testing

Property tests (`proptest`) for ENG-1, ENG-2, ENG-3, K-R1, K-R2 iteration order,
K-R6; unit tests for every error code, the input boundary rule (K-R5) and the stub
blinking device (K-R9, K-R10). Build check for `wasm32-unknown-unknown`.

# Engine errors (Phase F)

Source of truth for the catalogue: `spec/language/10-diagnostics.md`. These codes come
from the Synapse Engine (`crates/synapse-engine-core`), which runs the digital twin;
the compiler never emits them. The design is in `.kiro/specs/synapse-engine/`.
`neuron explain NE1201` prints the matching section.

## Kernel

### NE1201 invalid engine configuration

The engine was created with a step size of zero, a snapshot interval of zero or a
snapshot capacity of zero. The step size is the simulated time of one step in
nanoseconds (the twin uses 1 ms, `1000000`). Give every value a positive number.

### NE1202 signal type changed

A signal on the engine bus was written with a type (bool, integer or real) other than
the type of its first write. A signal keeps one type for the whole run, so a trace and
a replay can be read without guessing. Convert the value before writing it, or use a
second signal name.

### NE1203 rewind target outside the history

`rewind_to` asked for a step that is in the future or older than the oldest snapshot
kept. The engine keeps a bounded ring of snapshots (by default one every 100 steps, 64
of them). Rewind to a later step, or raise the snapshot capacity when the engine is
created.

### NE1204 device cannot be snapshotted

A rewind needs a copy of every virtual device, and one of them (named in the message)
does not support copies. The run itself is not affected; only rewind is unavailable.
Implement `boxed_clone` for the device, or restart the scene instead of rewinding.

## Scenes

### NE1205 invalid scene file

A `.scene.json` file (or a value passed to the twin API) could not be used. The message
names the item: text that is not JSON or not the format (`format` must be
`synapse-scene`, `version` must be `1`), an unknown field, a signal, entity or device id
used twice, a device kind that is not registered, a missing or wrong device parameter,
an input to a signal that is not declared, or a value that does not fit the signal's
type (an integer is accepted for a real). The schema is
`spec/schemas/scene.schema.json`; editors that read JSON Schema show most of these
problems while typing.

# Requirements: project folders

Status: v0.1 (2026-12-09). Owner: Martin. Reviewer: Hell. Applies to the web app and the
desktop app (they share the project model); the compiler and the CLI do not read these
paths (WASM accepts `neuron.toml` at any depth, every other entry is a source by name).

The files of a project were a flat mix of `neuron.toml`, `system.*`, and one `src/<device>.neuron`
per device. The project now separates what belongs to the whole system from what belongs
to each device.

| Id | Requirement | Acceptance |
|---|---|---|
| PL-R1 | The files of the whole project live in `sources/`: `neuron.toml`, `system.neuron` (the cell), `system.layout.json` (diagram positions), `system.bench.json` (3D bench positions) and `system.parts.json` (parts and wires) | a new project has exactly these under `sources/` and nothing of them at the root |
| PL-R2 | Every device has its own folder named after it, with its module `<id>/<id>.neuron` and the other files it needs next to it (`<id>/<id>.pins.json`, and what a translation writes for it later) | adding a device `uno` creates `uno/uno.neuron`; adding a pin choice creates `uno/uno.pins.json` |
| PL-R3 | The names `sources` and `.synapse` are reserved: a device cannot take them, and the explorer refuses a rename onto them | adding a device never yields the id `sources` |
| PL-R4 | One module of paths (`lib/layout.ts`) names every project file; no component writes a project path as a literal | grep finds no `src/${` or `"system.` literal outside `layout.ts` and tests |
| PL-R5 | Existing projects migrate on load: `neuron.toml` and `system.*` move into `sources/`, `src/<x>.neuron` becomes `<x>/<x>.neuron` and `src/<x>.pins.json` becomes `<x>/<x>.pins.json`; nothing is overwritten (a file already at the target stays and the old one is kept where it was); the result is saved. Importing a zip in the old layout migrates it the same way; export writes the new layout | a project saved before the change opens with its devices, links, bench and pins intact |
| PL-R6 | Only `.neuron` sources and the manifest are sent to the compiler: JSON and other files in the project never reach `check`, `run` or `emit` as if they were Neuron code | a project with `*.json` files checks without parse errors |

Out of scope: the CLI package layout (it reads `neuron.toml` at the root of the directory
it is given; pointing it at `sources/` works), the Core API project store.

## Results (2026-12-09)

- **Done:** lib/layout.ts names every path; new projects have sources/ and one folder per device; stored projects and old zips migrate (checked in the browser: a project saved with src/ and the flat system.* opened as rm/arm.neuron, plc/plc.neuron, sources/… and was saved migrated); only .neuron sources and the manifest reach the compiler.
- **Not done:** the CLI was not run on this layout. It reads 
euron.toml at the root of the directory it is given, so use 
euron check sources for the manifest and pass the device folders explicitly, or keep a copy of the manifest at the root. The repository's xamples/ and docs/ still show the old layout. The desktop app was not checked (it has no reference to these paths).
- **Open:** the Explorer drag-move of a device folder or file does not update the device list, as before.

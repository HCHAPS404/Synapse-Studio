# Design: projects, folders and multi-device systems

## Storage

One IndexedDB database `synapse`, store `projects`, one record per project:
`{ id, name, created, updated, devices: [{ id, kind, type }], folders: string[],
files: { [path]: text } }`. A whole project is written in one transaction, so a crash
never leaves half a project. Paths use `/`, no leading slash, no `..`. Empty folders are
kept in `folders`; non-empty ones are implied by file paths. Autosave 500 ms after the
last edit. Export/import as `.zip` with `fflate`.

## Routes (all static, so the PWA works offline)

| Route | What |
|---|---|
| `/projects` | start page: recent projects, New project, Import |
| `/ide?project=<id>` | the workbench with explorer, devices and editor |
| `/ide` | scratch mode (no project), as today |
| `/lab?project=<id>` | system diagram of the project (next task) |

## Device catalogue

Built by `pnpm build:targets` from `targets/boards` (all MCU boards) and
`devices/{plcs,fpgas,robots,hosts}` and `devices/media` (link media). A board without a
manifest in `devices/controllers` can be programmed, but `neuron cell check` needs a
manifest: the wizard says so (combine phase adds them).

## Templates

| Kind | `src/<id>.neuron` |
|---|---|
| mcu | blink of the board's LED |
| plc | one rung: `out = start and not stop`, `scan 10 ms` |
| fpga | 8-bit counter on the board clock |
| robot | home point and one PTP move |
| host | one periodic task with a log line |

The multi-device template adds `system.neuron` with one `device` line per device.

## System diagram

React Flow (`@xyflow/react`, MIT): nodes are devices, handles are ports (io names
parsed from each module), edges are links. The diagram is the editor of
`system.neuron`; positions live in `system.layout.json`.

# Tasks: projects and systems

| Id | Task | Requirements | Status |
|---|---|---|---|
| S1 | Device catalogue in `public/targets/index.json` (boards, devices, media) | P-R2 | done (local) |
| S2 | Project store (IndexedDB), templates, file operations | P-R1, P-R3 | done (local) |
| S3 | `/projects` start page and new-project wizard with devices | P-R1, P-R2 | done (local) |
| S4 | Explorer with folders, devices panel, editor on project files, autosave | P-R3, P-R4 | done (local) |
| S5 | Export / import `.zip` | P-R5 | done (local) |
| S6 | System diagram writing `system.neuron` and `system.layout.json` | P-R6 | done (local) |
| S7 | Problems from every file | P-R7 | todo |
| S8 | Our own system simulator in the lab (`src/lib/systemSim.ts`), Simulate button, live wires and ports | P-R8 | done (local) |
| S9 | "Show technical details" switch, simple mode in IDE, lab and diagram | P-R10 | done (local) |
| S11 | Lab components and live interaction (`parts.ts`, `PartNode.tsx`) | P-R11 | done (local) |
| S12 | PLC I/O monitor (`plc.ts`, `PlcMonitor.tsx`) | P-R12 | done (local) |
| S13 | FPGA boards: board labels from the model in the pin configurator; HDL simulation | — | labels done (local); HDL simulation combine phase (the interpreter does not run circuits) |
| S10 | Full co-simulation with loops, cell checks, cloud projects | P-R8b, P-R9 | combine phase |

## Results of S1–S6 (2026-11-28, local)

- `scripts/build-targets.mjs` adds `devices/` manifests (8) and link media (3).
- `src/lib/projects.ts`: IndexedDB store (one record per project), wizard templates per
  device kind (each checked with the compiler: no errors), add device, file and folder
  operations, `.zip` export/import (`fflate`). `src/lib/system.ts`: links and ports read
  from and written to `system.neuron`, layout in `system.layout.json`, media both
  devices speak.
- Pages: `/projects` (start page and wizard), `/ide?project=<id>` (explorer with folders,
  drag to move, devices panel, autosave, whole-project check), `/lab?project=<id>`
  (system diagram with React Flow: drag blocks, draw wires, link dialog, delete wires).
- Tests (`pnpm test`, vitest + fast-check): 12, including properties for zip round trip,
  folder move/remove, link print/parse, and that rewriting links keeps every other line.
- Typecheck, lint (0 warnings), build green; all pages static. Not checked by the
  agent: the pages in a browser.
- Remaining: S7 (problems of all files at once, today the open file plus the package
  check), S8 combine phase.
## Results of S8–S9 (2026-11-28, local)

- `src/lib/systemSim.ts`: devices ordered by links (loops reported), each program run
  through the compiler WASM `run` with a scenario built from the deliveries of the
  previous devices; delivery at the next period tick (`every`), latency compared with
  `within`. Checked with the real compiler in Node: UNO LED → PLC `start` every 20 ms
  starts the motor at 20 ms, stop at 1.2 s stops it, release re-latches at 1.3 s.
  6 new tests (timing properties, order property, delivery as scenario lines, budget,
  a failing device). 18 web tests in total.
- `/lab?project=`: ▶ Simulate (5 s), play/pause/scrub, wires orange while they carry
  "on", port values as "● on / ● off" (colour plus word), plain-language problems.
- Simple mode (`src/lib/details.ts`, `DetailsToggle`): friendly board names, pin uses in
  plain words, run summary instead of the trace, link speed presets, media in plain
  words ("Direct wire"); details show chip pins, raw names, trace, state hash, system
  file, `every`/`within` fields.
- PLC starter program now `motor = (start or motor) and not stop` (a beginner expects
  the motor to start; the normally-closed stop wiring is an expert convention).
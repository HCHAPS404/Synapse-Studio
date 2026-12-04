# Martin's work: status, details and pending items

Living document for Martin's phases (engine, digital twin, web, desktop, mobile). Updated
after every phase. Source of truth for task IDs and dates: `docs/roadmap.md`; Martin's
guide: `docs/martin.md`. Specs: `.kiro/specs/synapse-engine/`.

**Pushed on 2026-12-04 to the branch `feat/martin-engine-ide` (from `main` 9ff2911), for
review and merge into `develop` with Hell. Not on `main` yet.**

## Summary

| Phase | What | Status |
|---|---|---|
| Setup | Toolchains on Martin's PC | ✅ done |
| F1 | Engine kernel | ✅ done (local) |
| F2 | Engine API (JSON + WASM) and `.scene.json` | ✅ done (local) |
| F4 | Kinematics (6-axis, SCARA, profiles, PTP, linear) | ✅ done (local); S-curve and arc pending |
| F3 | 3D renderer (React + WebGL / Three.js) | 🟡 first slice done (local): `/lab` page; overlays, 60 fps check, worker, PWA pending |
| F5 | Physics (bodies, conveyors, grippers) | 🟡 conveyor, sensors, gripper done (local); 3D rigid bodies pending |
| F6 | Pneumatics, drives, sensors, electrical | ✅ done (local); electrical stays in Phase D (`NE0801`) |
| F7 | Virtual devices (with Hell) | ⬜ pending (needs Hell's adapters) |
| F8 | Scenarios A–D | 🟡 route A (bottling cell) done (local); B–D need F7 |
| F9 | Recording and replay | ⬜ pending |
| G1 | Design system (Figma) | 🟡 Martin's design delivered (`D:\SYNAPSE\Figma`); tokens, fonts, themes and the system diagram applied; screens being applied one by one |
| G2–G6 | Web IDE and virtual lab | 🟡 `/ide` microcontroller workbench (local): boards, pins, 3D board, i18n, code editor, Run on the 3D LED; serial (UART), debugger, saving pending |
| G7 | Desktop app (Qt) | 🟡 Qt 6.12.1 (PySide6) installed; `apps/desktop` shell with the web IDE and the `synapse` bridge (ports, `neuron flash`) done (local). Pending: Flash button in the IDE (DQ4), installers (DQ5), embedded daemon (DQ6), a real UNO flash |
| G8 | Android app | ✅ remote done (local): cells, telemetry, supplementary E-STOP, settings; APK builds; relay test pending |

## Decisions

| Date | Decision | Why | Confirm with |
|---|---|---|---|
| 2026-11-27 | DG-1: desktop and 3D modelling app in **Qt**; web viewer in React + WebGL (Three.js); UI design in Figma (Martin has a student account) | Martin and his coworker's choice | Hell (DG-1 was shared) |
| 2026-12-04 | Desktop in **PySide6** (Qt for Python), hosting the web IDE in Qt WebEngine | Qt from PyPI with `uv`: no Qt account, CMake or MSVC; QtWebEngine and QtSerialPort included; the Python Edge Daemon can run inside later | Hell approved Qt |
| 2026-12-04 | Pin configurator = Martin's pinout diagrams (`pinout.svg` from the model folders); the table stays only for boards without a model | Martin: the pinout must look like the model folders | — |
| 2026-11-27 | Engine errors use the new range `NE12xx` | the range was free; the compiler never emits them | Hell (catalogue owner) |
| 2026-11-27 | Twin step 1 ms by default | MCU simulators run cycle-level inside `step_to`, so a coarse twin step loses no MCU fidelity | Hell |
| 2026-11-27 | All trigonometry in the engine through the pure-Rust `libm` crate | `std` calls the platform math library; native and WASM must give the same bits | — |

## Setup (done)

Installed on Martin's PC: Rust 1.100.1 + `wasm32-unknown-unknown`, MSVC linker, Node 26,
npm 11, pnpm 9.15.9, wasm-pack 0.15.1, PowerShell 7.6, Python 3.12, uv. Execution policy
`RemoteSigned` for the user (npm needs it). Kiro's sandbox had to be turned off so the
agent can run `cargo` and `pnpm`.

Known issues on this PC:
- **Windows App Control** sometimes blocks a freshly built build script or test binary
  (os error 4551). Rerunning the same command works.
- `cargo new` inside the repo adds the new crate to the workspace; create scratch
  projects outside the repo.

## F1 · Engine kernel (done, local)

- Crate `crates/synapse-engine-core` (only dependency `thiserror`, no `unsafe`).
- Fixed step in integer nanoseconds; world of entities and typed components in
  deterministic order; signal bus (bool, int, real) whose writes become visible at the
  next step, so the order of systems does not matter; scheduled inputs with a journal;
  seeded RNG; 64-bit state hash; snapshots every 100 steps (64 kept) and `rewind_to`.
- `VirtualDevice` trait for Hell's MCU/PLC/FPGA/robot simulators (the shape proposed in
  `docs/martin.md` plus `boxed_clone` for rewind and `hash_into` for the state hash).
- Errors `NE1201`–`NE1204` in `docs/errors/engine.md`, `spec/language/10-diagnostics.md`
  and `neuron explain`.
- Tests: 32 green (7 property tests: same inputs → same hash; rewind then replay → same
  hash; system order does not change results). Builds for WASM. Clippy clean.
- Pending: Hell's review of the spec and of the device trait.

## F2 · Engine API and `.scene.json` (done, local)

- Crate `crates/synapse-engine`: scene format v1, device registry (built-in `blinker`),
  JSON API `Session`, wasm-bindgen class `SceneEngine` for the browser.
- Contract `spec/engine/api.md` (Rust for F7, JavaScript for the web, notes for Qt).
- Schema `spec/schemas/scene.schema.json` (generated; a test fails if it drifts;
  regenerate with `cargo run -p synapse-engine --example export_schema`).
- Sample scene `scenes/blink.scene.json`: a generic board blinks a lamp every 500 ms; a
  switch input turns it off at 2 s.
- Error `NE1205` (invalid scene).
- Tests: 11 green, including "loader never panics" and "same hash through the API".
  JavaScript smoke test on the real `wasm-pack` build from Node: load, run, colours,
  rewind hash, error code, schema.
- Pending: Hell plugs the AVR/RP2040 simulators in as device kinds (F7).

## F4 · Kinematics (done, local)

- Crate `crates/synapse-engine-kinematics`; spec `.kiro/specs/synapse-engine/f4-kinematics.md`.
- DH arms (revolute and prismatic joints, limits), FK, geometric Jacobian, damped
  least-squares (Levenberg–Marquardt) IK with deterministic restarts; analytic SCARA
  with elbow choice; trapezoidal profile; synchronised PTP; linear Cartesian motion with
  slerp orientation.
- Tests: 11 green + 2 doctests. **Acceptance met:** FK(IK(p)) ≈ p within 1e-6 m and
  1e-6 rad on a generic 6-axis arm (random poses inside the workspace, away from the
  wrist singularity), within 1e-9 on the SCARA. Also: Jacobian vs finite differences,
  profile limits, PTP synchronisation, linear samples on the segment. WASM build ok.
- Found while testing: random straight lines can leave the reach or the joint limits;
  the linear motion now falls back to a full IK search, and unreachable lines report
  `NoConvergence` instead of producing a wrong pose.
- Pending: S-curve (jerk-limited) profile, circular arc motion, analytic 6-axis IK, and
  wiring the arm into scenes as a system (with F8).
- Note: the IK property tests are fast in release; in debug they take a few seconds.

## F5 (subset) and F6 · Machine models (done, local)

- Crate `crates/synapse-engine-models`; spec `.kiro/specs/synapse-engine/f5-f6-models.md`.
- Every model is a component plus one generic `ModelSystem<T>`: reads signals at the
  start of the step, advances, writes outputs (visible next step).
- Models: pneumatic cylinder with 5/2 monostable or bistable valve and reed switches;
  DC motor (electrical + mechanical equations); stepper with step/dir and lost steps
  above the pull-out rate; hobby servo with slew limit; ideal ADC; conveyor with items
  and optical / inductive beam sensors; gripper.
- Linear positions are integers in micrometres with exact remainder integration, so
  timings are exact and identical on every platform.
- Tests: 12 green, all with hand-computed values, e.g. cylinder reed on at exactly
  196 ms, DC motor first step 3 rad/s and steady 238.095 rad/s, stepper 50 pulses = 90°
  and 40 lost at 100 pulses/s, servo 150 steps for 90°, ADC codes.
  **F5 acceptance met:** the bottle stops at the sensor at 270 250 µm in the same step
  every run (sensor at 1081 ms, motor off at 1082 ms). Rewind property over models.
- Pending: 3D rigid bodies with contacts and friction (Rapier only as a test oracle);
  valve flow dynamics; scene-file entries for these models (`.scene.json` v2 or a
  `models` section) so scenes can use them without Rust code.

## F3 · 3D renderer, first slice (local)

- `apps/web/src/app/lab/page.tsx` + `src/components/lab/VirtualLab.tsx`: loads
  `scenes/blink.scene.json` into the engine (WASM), draws every entity with Three.js
  through react-three-fiber (boxes, spheres, cylinders, indicator colours), orbit camera,
  Play/Pause, Rewind 1 s, Restart, a signal table with Toggle buttons for boolean
  inputs, time, step and state hash. The engine owns time; each frame asks it to catch
  up with the wall clock (at most 100 ms per frame).
- `src/engine/client.ts`: typed wrapper over the WASM class (`Twin`).
- `pnpm build:engine` (`scripts/build-engine.mjs`) runs wasm-pack and copies the module
  to `public/engine/` and the scenes to `public/scenes/` (all three outputs git-ignored).
- Verified: `pnpm typecheck`, `pnpm lint`, `pnpm build` green; `/lab` prerendered as a
  static page; `next start` serves the page, the `.wasm` (application/wasm, 593 KB) and
  the scene. **Not verified by the agent:** the picture in a browser (no browser here).
  To see it: `cd apps/web; pnpm build:engine; pnpm dev`, open http://localhost:3000/lab.
- New web dependencies: `three` 0.187, `@react-three/fiber` 9.8, `@types/three`.
- Pending to meet the web rules and F3 acceptance:
  - UI strings through `next-intl` (G1); today they are plain English in the component.
  - Run the engine in a Web Worker (today it runs on the main thread; fine for the blink
    scene, needed for heavy scenes).
  - Offline PWA (Serwist) for the lab (G2/G6).
  - Types of the API answers generated from a schema instead of hand-written in
    `client.ts` (the scene schema exists; the answer schema does not yet).
  - Overlays (zones, paths, signals, latency), gizmos; colour-blind-safe signal colours
    and ARIA labels on canvas controls; measure 60 fps on the bottling scene (needs F8).
  - **Vercel has no Rust**: before deploying, either build the engine in GitHub Actions
    and publish the package, or commit the built `pkg` and `.wasm`. Decide with Hell.

## F8 · Route A bottling cell (done, local)

- Scene `scenes/bottling.scene.json`: belt (0.2 m/s, 1.2 m), three bottles, beam sensor
  at the filling station, fill valve, pneumatic capper (80 mm, 0.4 m/s). Generic shapes
  and round numbers; colour-blind-safe indicator colours (Okabe–Ito blue and orange).
- `.scene.json` gained two optional fields (still version 1, old files stay valid):
  `models` (machine models from F5/F6) and `entities[].motion` (an entity follows a
  signal along one axis). Spec addendum in `f2-scene-api.md`.
- Device kind `bottling_controller`: a generic stand-in for the PLC program (run belt;
  at the sensor stop and fill 0.8 s; cap down to its reed switch and back; release;
  count). **Replace it with the real PLC program on a virtual PLC when we combine with
  Hell's work (F7).**
- `/lab` has a scene picker (bottling cell first, blink second).
- Tests: 4 new (13 in the crate). Hand-computed: belt on at 1 ms, sensor at 351 ms,
  belt stopped at 352 ms with the bottle at 570 200 µm, capper at 1152 ms; three bottles
  filled, capped and counted by 12 s; same hash after rewind; invalid models give
  `NE1205`.
- **Native vs browser:** the native build and the WASM build give the same state hash
  after 6 s of the bottling cell (`f1f2d973525d38e3`), checked with the new example
  `cargo run -p synapse-engine --example run_scene -- scenes/bottling.scene.json 6000`
  and the wasm-pack build in Node.
- Pending: routes B–D (need F7), free builder, fault injection, the 60 fps measure in a
  browser.

## IDE · microcontroller workbench, first slice (local)

- Spec `.kiro/specs/ide-mcu-workbench/` (requirements, design with decision D-1 for
  the Qt desktop, tasks). Board order agreed: Arduino, ESP32, MSPM0C1104, PIC.
- Page `/ide`: activity bar (MCU active; PLC, FPGA, robot greyed out; link to the lab),
  board picker with search and a simulation badge ("Firmware simulated" for ATmega328P
  and RP2040, "Program simulated" for the others), pin configurator (functions, "use
  as", signal names, conflicts in red and in the Problems panel, crystal/reset pins
  reserved), interactive 3D board (generic procedural model: hover a pin to see its
  name and functions, click to select it; "Run blink demo" lights the on-board LED from
  the engine), properties panel, bottom panel (output, problems, serial), status bar.
- All UI strings through `next-intl`: `messages/en.json` (default), `messages/es.json`.
- To see it: `cd apps/web; pnpm build:assets; pnpm dev`, open http://localhost:3000/ide.
- **Decision for Hell (D-1):** the Qt desktop app embeds the same web IDE
  (`QWebEngineView`) and adds USB/serial flashing and local vendor compilers.
- **For Martin in Figma:** the layout is temporary on purpose; the regions are in
  `ide.module.css` (one CSS grid). Redesign freely; then the code follows the design.
- **For Martin in Blender:** the 3D board is procedural (PCB, headers at 2.54 mm,
  chip, LED). Your generic models can replace it later as glTF (`.glb`) files; keep
  real sizes in metres and name the pin objects after the board labels (`D13`, `A0`…)
  so hover and click keep working.
- **Code editor (added):** Monaco with Neuron colours, errors from the compiler while
  typing (same `NE####` as `neuron check`), hover, Format (Shift+Alt+F). Starts with a
  blink program for the chosen board. **Run** checks, simulates 10 s, shows the trace
  in Output and plays the LED on the 3D board. Monaco is served locally (works offline).
  Uses Hell's compiler WASM as is.
- Pending: UART bytes in the serial monitor and the debugger (after F7), other outputs
  than the LED on the 3D board, saving the code/layout/assignments, MSPM0C1104 and PIC
  descriptions and boards with few pins (combine phase).

## Log in / log out (local, 2026-12-04)

- Spec `.kiro/specs/web-auth/`. `/login` page (email, password, keep me signed in, continue
  without an account), account menu with Log out on the projects page, the IDE status bar
  and the diagram toolbar. Uses Hell's `POST /v1/auth/login` and `POST /v1/guest` as is.
- Calls go through the same-origin proxy `/core/*` (Next rewrites to `NEXT_PUBLIC_API_URL`),
  so localhost needs no CORS change. `apps/web/.env.local` now points at Render.
- **Found:** the live Render service only answers `/health` (database ok on Neon). Every
  other route, including `/v1/auth/login` and `/v1/guest`, is 404: Render runs an old
  deployment, not the Docker build of `main` (E2.10). Login works once Render deploys `main`
  with `SYNAPSE_JWT_SECRET`, `SYNAPSE_SIGNING_KEY`, `SYNAPSE_GUEST_IP_SALT` set, and an
  engineer account exists (`synapse-core create-engineer`). Until then the page says
  accounts are not available and offers to continue without an account.
- Vercel picks this up only after we push (combine phase).

## Remaining Figma screens, problems, pins, offline, worker, S-curve/arc (local, 2026-12-04)

- **IDE workspace (3C):** rail Files / Devices / Lab, resizable panels with splitters (drag or
  arrow keys), Problems as a File / Line / Message table (3G.3): a row opens the file at the
  line; error lines are outlined with a fault glyph in the editor; problems of every file.
- **Wizard (3B.1–3B.4):** four steps with a step indicator (completed / current / upcoming),
  Back / Next, one validation message per step, device catalogue as board cards by kind,
  review with editable names.
- **States (3G.1, 3G.2):** no projects with a New project action; project not found with a
  way back to /projects (IDE and diagram).
- **3D twin (3F):** Play / Pause / Rewind / Restart, `mm:ss.mmm` time readout, signal cards
  ON / OFF / FAULT / FORCED / UNKNOWN (bar + icon + word), Toggle and Force; all strings
  through next-intl.
- **Pin choices saved (W11):** projects in `src/<device>.pins.json`, scratch mode in the
  browser per board (property test for the file format).
- **Offline (PWA):** `public/sw.js` + `manifest.webmanifest` (hand-written service worker
  instead of Serwist: cache-first assets, network-first pages). Registered in production.
- **Web Worker:** interpreter runs (Run, PLC monitor, system simulation) go to
  `src/compiler/worker.ts`; if the worker cannot start, they run on the main thread.
  Not checked by the agent in a browser.
- **Robot motion (F4.3):** jerk-limited S-curve profile and circular arc through three
  points; 4 new tests.

## Android remote (local, 2026-12-04)

- `apps/mobile`: build with `cd apps/mobile; .\gradlew.bat testDebugUnitTest assembleDebug`
  (APK in `androidApp/build/outputs/apk/debug/`). Protocol types and theme are generated
  (`node apps/mobile/scripts/gen-protocol.mjs`, `gen-theme.mjs`); never edit them by hand.
- Demo cell works offline; relay mode connects to `ws://…/relay` with an optional token.
- E-STOP is supplementary: hold 1 s, the screen shows "stopped" only when the daemon reports
  `tripped`. Verified by a unit test.
- Pending: test against Hell's relay server; 3D viewer (later); APK in Releases at upload.

## Lab components, PLC and FPGA workbenches, Android spec (local, 2026-12-04)

- **Lab components:** LED, push button, switch, potentiometer, buzzer in the system
  diagram (`system.parts.json`), wired to device pins with dashed wires. During a 30 s
  simulation the user presses, toggles and turns them; each action re-runs the system
  with all actions so far (deterministic). Checked end to end with the real compiler.
- **PLC workbench:** for `for plc` files the IDE adds the **I/O monitor** tab: I/O table
  with addresses, live ON/OFF/FORCED/UNKNOWN states (icon + word + token colour),
  switch and force inputs while running, rungs lit when energised.
- **FPGA workbench:** FPGA boards use their model labels (LD0, SW0, BTNC, JA1…). HDL
  circuits do not run in the interpreter yet (it returns no events): combine phase.
- **Android (G8):** spec `.kiro/specs/android-remote/`; waiting for JDK 17 and Android
  Studio on Martin's PC (task A0).

## Figma design applied, first pass (local, 2026-12-03)

- Source: `D:\SYNAPSE\Figma` (35 files: tokens, foundations, components, lab components,
  14 screens, 3 states). Token files copied to `apps/web/design/tokens/`;
  `pnpm build:tokens` writes `src/styles/tokens.css` (75 CSS variables, dark default,
  light under `[data-theme="light"]`, Figma names: `--color-bg-panel`, `--space-8`…).
- `src/styles/globals.css`: base controls following the core-control masters (secondary
  buttons, primary = accent fill, focus ring `color/focus/ring`, errors with icon + text).
  Inter (UI) and Roboto Mono (code) self-hosted by `next/font` (no requests to Google).
- Every page uses the tokens instead of the temporary colours; theme switch
  (dark/light) in the IDE status bar, the projects page and the diagram toolbar.
- System diagram follows the wiring masters: right-angle wires, labels in Roboto Mono,
  kind colour bar on each device block, round port handles with ✓ when connected,
  signal colours from the tokens (on = green, off = grey).
- Next screens to match exactly: IDE workspace (files/devices/lab rail, tabbed editor,
  properties), wizard steps 3B.1–3B.4, 3D twin with the signal list
  (ON/OFF/FAULT/FORCED/UNKNOWN), empty and error states.

## Nexys A7 model not visible: fixed (local, 2026-12-03)

- Cause: the board picker only listed microcontroller boards (`targets/boards`); FPGA
  boards live in `targets/fpga`, so the Nexys model was never requested.
- Now `pnpm build:targets` adds the 3 FPGA boards (Nexys A7-100T, Artix-7 35T board,
  iCE40UP5K); the picker groups "Microcontrollers" / "FPGA boards"; an FPGA board starts
  with an HDL counter on its clock pin (E3 on the Nexys, checked clean by the compiler);
  the wizard and "add device" list FPGA boards under FPGA.

## Board models from Blender in the IDE (local, 2026-12-03)

- Martin's 8 models (UNO R3, Nano, Mega 2560, ESP32-S3 DevKit, Pico, Pico 2 W, Nexys A7,
  Raspberry Pi 5) follow one convention (`pin_`/`led_`/`btn_` objects, metres, Y up,
  board centre at the origin, `pinout.json`), so one loader handles all of them.
- `pnpm build:models` shrinks them for the web (39 MB -> 10.4 MB) without changing names
  or geometry. Set the folder once in `apps/web/.env.local`:
  `SYNAPSE_MODELS_DIR=D:\SYNAPSE\Modelos`.
- The 3D board tab uses the model: hover a pin, click to select, LEDs and output pins
  light up from the program. Boards without a model keep the simple board.
- Review of the UNO model: geometry and naming are exact; to fix in Blender: mirrored
  markings (CH340G, ATMEL MEGA328P, ICSP "GND"), power-header silkscreen (IOREF), and the
  "ATMEL" brand word (and ask Hell about the big "UNO R3" text). Datasheets and vendor
  pinout pictures stay out of the repo.
- Martin's next models: PLCs, lab benches, the robot arm.
- Decide at upload: commit the optimized models or use Git LFS.

## Projects, folders and the system diagram (local)

- Spec `.kiro/specs/projects-and-system/` (format: `neuron.toml`, `src/<device>.neuron`,
  `system.neuron`, `system.layout.json`, the same files the CLI uses).
- `/projects`: create (wizard: name, template, one or more devices from all boards,
  PLCs, FPGAs, robots and hosts), open, rename, duplicate, delete with confirmation,
  export and import `.zip`. Stored in the browser (IndexedDB); no login.
- `/ide?project=<id>`: explorer with folders (new file, new folder, rename, delete,
  drag a file onto a folder), devices panel (add a device later), autosave, each device
  file opens with its board; Run for microcontrollers.
- `/lab?project=<id>`: **system diagram**. Devices are blocks with their ports (read from
  their code), drag from an output to an input to create a link, choose the medium
  (only media both devices speak), period and latency budget; it writes the `link`
  line in `system.neuron` and the positions in `system.layout.json`.
- **Our own system simulator (lab):** ▶ Simulate runs every device and its links in
  the browser (each program in the interpreter, outputs delivered to the next device
  with the link timing). Wires light up while they carry "on", ports show "● on/off",
  problems are said in plain words (a device that cannot run, a link that is too slow,
  a loop). Loops are simulated in one pass for now.
- **Simple by default:** a "Show technical details" switch (status bar, lab, diagram)
  hides chip data, raw names, traces, hashes and the system file from beginners.
- Figma: see `docs/figma-brief.md` (tokens, components, screens, hand-over, Blender rules).
- Combine phase: run the whole system (Hell's `neuron cell sim`), link budget checks
  (`NE0701`) in the diagram, cloud projects with versions (Core API), device manifests
  for boards that lack one.

## Important notes for Hell and for uploading

- GitHub already has an old branch `feat/engine-kernel` (at `a04682f`, no work on it).
  The local branch starts from the current `main` (`9ff2911`), so pushing needs either a
  force push of that branch or a new branch name. Ask before doing it.
- Files outside Martin's crates that were touched: root `Cargo.toml` / `Cargo.lock`
  (new members, `libm`), `spec/language/10-diagnostics.md` (range `NE12xx`),
  `crates/neuron-cli/src/explain.rs` and `crates/neuron-sema/tests/catalogue.rs`
  (engine error docs and codes are checked), `docs/kiro-log.md`.
- Before pushing: run the whole workspace (`cargo test --workspace`,
  `cargo clippy --workspace --all-targets -- -D warnings`), update the F rows of
  `docs/roadmap.md`, and commit with `git commit -s`.

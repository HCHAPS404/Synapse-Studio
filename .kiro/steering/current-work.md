---
inclusion: always
---

# Current work and session handoff (updated 2026-11-20)

Read this first in every new session. It records the state, the decisions and the
working rules agreed with Hell (the user) that are not written anywhere else. Update it
when a task finishes; delete sections that become obsolete.

## People and how to work with Hell

- Hell is the lead (language, compiler, services, hardware, AI). Martin is the teammate
  (engine, twin, web, mobile); his guide is `docs/martin.md`.
- Hell writes in Spanish: **answer in Spanish**. Code, comments, docs, commits: English.
- Hell wants speed, quality and few wasted tokens. He gave standing approval to execute
  what is needed; work autonomously, task by task.
- After **each finished task**: tests green, `docs/kiro-log.md` entry, roadmap and README
  status updated, Conventional Commit with `-s`, push to `develop`, check CI.
- Report results with tables when useful. Be honest about what is verified and what is not.

## Repository state

- Working copy: **`C:\dev\Synapse-Studio`** (primary). `E:\PROYECTOS\HACKATHONES\Kiroween 2026`
  is only a backup: a loose USB cable damaged files five times; on 2026-11-19 `chkdsk /f`
  removed 65 tracked files, restored from git. Do not work on E:.
- GitHub `HCHAPS404/Synapse-Studio`. `develop` = `d1c963d` (C1 + C2, CI green); the work
  of C3 to C7 is local and not yet committed or pushed when this was written.
  The C: clone has `git config user.name hchaps404` and `user.email helmut.chs@gmail.com`. `main` = `a04682f`
  (promote `develop` to `main` at the next gate with `tools/promote-main.ps1`, after asking).
  Tag `phase-b-software` = `a04682f`. Martin's branch: `feat/engine-kernel`.
- Toolchains: `%USERPROFILE%\toolchains` (w64devkit gcc 16.2, avr-gcc 7.3, avrdude 6.3,
  arm-none-eabi-gcc 15.2.1). Rust 1.99.1, Python 3.12, uv, Node 24, pnpm 9, gh.
- Agent permissions: `%USERPROFILE%\.kiro\settings\permissions.yaml` (paths point to C:;
  backup `permissions.yaml.bak`). The agent cannot edit it; Hell does.

## Terminal and tools (important)

- The editor terminal often garbles or drops output and returns exit code -1. Run long
  jobs detached and read their logs: `tools/job.ps1 -Cmd "..." -Log name.log` writes
  `out/name.log` ending with `JOB END exit=N`. Run one cargo job at a time (they block on
  the build lock). The file reader can lag a few seconds behind new files.
- **How to launch it (agent):** call the shell tool with `run_in_background: true` and the
  command `powershell -NoProfile -ExecutionPolicy Bypass -File tools\job.ps1 -Cmd "cargo ..." -Log x.log`.
  Do NOT wrap it in `Start-Process ... -WindowStyle Hidden` from the agent shell: on
  2026-11-19 that silently never ran (no log file). Read `out/x.log` with the file reader.
- When the agent shell stops running commands at all (even a one-line `Out-File`),
  Hell has to restart the editor terminal or Kiro. Both times on 2026-11-19 it died right
  after a long foreground wait (`Start-Sleep` loops of minutes); a third time it died
  after a single `Start-Sleep 25` while a cargo job ran. Avoid `Start-Sleep` in the agent
  shell altogether: poll a background job only by reading its log with the file reader.
  The file reader keeps working while the shell is frozen.
- **Memory (2026-11-21):** a full rebuild with one rustc per core ran the PC out of RAM
  and page file (os error 1455, "memory allocation failed") and froze the editor.
  `tools/job.ps1` now sets `CARGO_BUILD_JOBS=2` unless it is already set. Changing a
  feature of a shared dependency (e.g. `serde_json`) rebuilds the whole workspace.
- **Always read the GitHub CI result** (`gh run list --branch develop --limit 3 --json
  conclusion,headSha`) after a push; a green local run is not enough. On 2026-11-21 the CI
  of `c6fbae6` and `69cf5bf` failed: a proptest of `neuron-wasm` hit, with another random
  seed, a panic in the ST lexer (`$` before a multi-byte character). Never promote `main`
  without a green CI on the `develop` tip.
- Sub-agent rule that worked (C5.3 to C7): edit files only with the file tools, never from
  the shell; poll jobs only with the file reader.
- `tools/phase-check.ps1 [-MessageFile f]`: everything CI runs (CLI checks on examples,
  corpus and lib, smoke runs including `neuron emit` and `neuron import`), then
  `tools/ship.ps1` (fmt, clippy, tests, commit -s, push).
- `tools/verify-worktree.ps1`: compares every tracked file with git (disk damage check).
- Windows App Control may block fresh test executables (os error 4551): rerun.
- If `target/` gets damaged, delete it or set `CARGO_INCREMENTAL=0`.

## Phase status

| Phase | Status |
|---|---|
| 0, A, B | done. B4–B9 verified without hardware; device steps pending (G2 UNO, I2 boards, I3 FPGA, ESP32-S3 TFT) |
| C | **done** (C1–C7, 2026-11-20; 517 workspace tests). Open: hardware sessions I5 (yaskawa profile, vendor import, ST kernel on a PLC) and I6 (SPEL+ dialect, `NeuronSlave.prg`, `NeuronLib.prg`), `--ros2`, timers/counters/fsm in the Python emitter |
| E1 | **done** (2026-11-21): `crates/neuron-wasm` (JSON API in `src/api.rs`: check, format, hover, definition, run, test, emit, importSource, version; wasm-bindgen exports on wasm32; CI builds `wasm32-unknown-unknown`), `crates/neuron-py` (PyO3, maturin, excluded from the workspace: `cargo test --workspace` never builds it), usage in `packages/wasm-glue/README.md`. Martin's G3 is unblocked. The E4 relay contract (`spec/protocols/relay.md`) is also done |
| D, E (E2–E7), H | not started (D1–D2 next) |
| F, G | Martin, not started; his F2 engine WASM API and `.scene.json` are overdue |

Phase B facts: `neuron test examples` passes 18/18 since A10.12 (each test runs its module
and what it refers to). Open spec items: independent review for `spec-v1.0`, VS Code
extension manual test.

## Phase C: done

Spec: `.kiro/specs/neuron-translate/` (requirements T1–T9, design, tasks with a "Results of"
paragraph per task). User guide: `docs/translation.md`.

- Crates: `neuron-emit` (framework, `iec`, `spel`, `python`, `kernel`), `neuron-st`,
  `neuron-spel` (virtual PLC and robot controller), `neuron-import` (`st`, `scl`, `plcopen`,
  `spel`, `c`, `verilog`), and in `neuron-cli` the module `src/translate.rs` with
  `neuron emit <st|scl|plcopen|spel|python|kernel> ... [-o dir] [--profile] [--robot]
  [--policy]` and `neuron import <st|scl|plcopen|spel|c|verilog> <file> [-o out.neuron]`
  (tests: `crates/neuron-cli/tests/c7_translate.rs`, 15 tests).
- CI and `tools/phase-check.ps1` run smoke steps: emit st, spel, python, kernel, then
  import of the emitted ST and `neuron check` of the result. CI sets `NEURON_REQUIRE_PYTHON=1`.
- Not exact, by design (the fidelity reports say it): IEC timers (`equivalent`, one scan),
  sequences (two scans), SPEL+ motion time and `blend`, 16-bit kernel arithmetic.
- Open: see the Phase status row (I5, I6, `--ros2`, Python timers/fsm), the
  the SPEL+ kernel's integer I/O uses modelled `InW`/`OutW` (real statements: I6), no C emitter for `core` functions.

Closed after C7 (2026-11-20): the Python emitter covers blocks, fsm, sequence, types,
contracts and a ROS 2 node (stub-tested); `neuron emit c` (C99 for `core`); the SPEL+
kernel is checked on integer ports (`OutW`/`InW`, to confirm in I6).

## Phase D: spec accepted (2026-11-20), in progress

Spec: `.kiro/specs/neuron-cell/` (requirements D-R1 to D-R11, design, tasks D1.1 to D7).
Hell accepted the three decisions and the order (E4 first, E1 alongside D1-D2, then
D3-D7). Decisions:
1. Link endpoints generated as NIR items added to each device package (every backend
   gets them for free) instead of per-backend endpoint code.
2. Co-simulation runs NIR in the reference interpreter, not the translated code in the
   virtual PLC/controllers (sound because Phase C checked translations against it).
3. Dossier as Markdown plus a self-contained HTML with inline SVG; PDF printed from it.
New codes planned: `NE0704` (placed on a device that cannot run the dialect), `NE0705`
(no device fits). Implemented today: none of NE0701, NE0703, NE0801, NE0805.

Done on 2026-11-21: E4 contract (`23d31d3`), E1 bindings (`c6fbae6`), ltm-power memory
(`69cf5bf`; recall with `python ltm/bin/ltm.py files --limit 10` and `checkpoints --days 3`).

Next steps, in order:
1. D1.1, D1.2 (device manifests), then D2.1, D2.2 (partitioner) with E2 (Core API) alongside.
2. D3.1 to D7, one task per commit, then E3, the E4 relay server, E5, E6.
3. E7 when Hell has put the Neon and Render secrets in GitHub Actions secrets.
Ask Hell before promoting `develop` to `main`. Save an ltm checkpoint after each task.

## Phase C design decisions (keep them)

- Emitters read NIR only; importers write Neuron **source**, analyzed normally.
- PLC scan order (spec 14.3, matches the interpreter): safety (safety rules, reset, then
  `IF neuron_fault THEN <safe state>; RETURN`), rungs/rules/sequences/fsm in source order,
  then every std FB called once (end of scan) with **shadow input variables**
  (`jam.input = x` → `jam_IN := x;` and `jam(IN := jam_IN, PT := T#3S);`), then time
  accumulators advance by one scan.
- Timers: interpreter counts scans from the first true scan; IEC wall clock lags one scan.
  Fidelity `equivalent`; a timer loop (flasher) gets one scan longer per timer per cycle.
- Sequences: CASE over straight-line blocks with a bounded WHILE (pc, el, go, guard) so a
  wait is checked at once, like the interpreter. Bound: two scans earlier or later.
- `fault F` → `neuron_fault := TRUE; neuron_fault_code := n; <safe state>; RETURN;`
  with the code table in `wiring.md`.
- Profiles: `generic` (PROGRAM + CONFIGURATION) and `yaskawa` (GlobalVars.st, VAR_EXTERNAL,
  no CONFIGURATION; to be confirmed in session I5). SCL: FUNCTION_BLOCK + cyclic interrupt
  OB `Neuron_Cyclic_<name>` + `PLC_tags.csv`; memory lives in the instance DB.
- PLCopen: LD when all rungs are contact/coil networks, SFC when the module is one
  sequence, otherwise an ST body. Deterministic `creationDateTime`.
- Robot: SPEL+-style mapping in the design doc; vendor details to confirm in session I6.
  No vendor manuals copied, names only descriptive.

## Hardware testing plan (Hell, set on 2026-11-20)

Tests are on standby in the repo: software is checked without hardware, and every item
that needs a physical device stays pending until its session.
- **Tonight (20 nov):** Arduino boards (G2 UNO, I2) and the Raspberry Pi 5 (I4 host node).
- **Next week:** PLCs (I5), robot arms (I6), FPGAs (I3) and more complex cells (I7).
- **Drone (new, I9):** hexacopter with a Pixhawk 4. Inventory and bench only. The repo has
  no MAVLink adapter, no drone manifest and no spec for it; the roadmap listed drones
  as future work. Do not claim flight support. Needs a spec first (link, manifest,
  safety: arming, geofence, failsafe, propellers off on the bench).
- Pending because they need a device: yaskawa ST profile and vendor import (I5); SPEL+
  dialect, `NeuronSlave.prg`, `NeuronLib.prg` (I6); ST kernel on a PLC (I5); everything in
  B4-B9 on boards (I2, I3); Python `host` node on the Pi 5 (I4).
- Rule: work that does not need a device is done in the repo, not left pending.

## Cloud services (2026-11-22)

- Neon: project `synapse-studio` (`muddy-glade-31845276`, AWS US East 2 Ohio, branch `production`),
  linked in `services/core` (`neon.ts`, `.neon`; `.env.local` is ignored). Only Postgres is on.
- Render: `synapse-core` (Starter, Blueprint from `main`) at https://synapse-core-jqqk.onrender.com;
  `/health` returned ok with database ok. Secret `SYNAPSE_DATABASE_URL` is set in the dashboard.
- **Known debt (TODO region):** Render runs in Oregon, Neon in Ohio. Fix and cost are in the
  comment at the top of the service in `render.yaml`. Hell chose to leave it for now.
- Neon MCP API key id 3566976 sits in `~/.kiro/settings/mcp.json`; revoke it with
  `neon api-keys revoke 3566976` when setup is finished.
- Web: `apps/web` is a placeholder Next.js 16 page that reads `/health` (spec
  `.kiro/specs/web-skeleton/`, self-contained, own `pnpm-lock.yaml`; TypeScript 6 and
  ESLint 9 are pinned on purpose). Verified locally end to end against Render.
- Vercel: https://synapsest.vercel.app (Root Directory `apps/web`, `NEXT_PUBLIC_API_URL`
  set); shows "Connected", database ok. The first URL `synapse-studio-eight.vercel.app`
  redirects (307) to it. `synapse-studio.vercel.app` and `synapsestudio.vercel.app` belong
  to OTHER people: never use them. `SYNAPSE_CORS_ORIGINS` lists synapsest and -eight.
- Open in E7: Neon `dev` branch, spending caps (Hell), judge app (E2 + G6).

## Handoff 2026-12-04: F+G integrated, everything deployed

`main` = `develop` = `5e1e520`. Martin's branch `feat/martin-engine-ide` was reviewed and
merged (tag `phase-fg-integrated`): Synapse Engine (crates `synapse-engine-core`,
`-kinematics`, `-models`, `synapse-engine` with a WASM API), `apps/web` (IDE workbench,
virtual lab, pinout diagrams, projects, login), `apps/desktop` (Qt), `apps/mobile`
(Android). His compiler touch was minimal and correct (registered `docs/errors/engine.md`,
NE12xx). Progress now 65/90 (72%). F/G tasks compile and build; per-task end-to-end
acceptance is Phase J.

**Deployment is live and was a long debugging session — do not regress these fixes:**
- Render `synapse-core` is Live on Docker (Standard 2 GB, paid from the hackathon credit).
  The Dockerfile needed: `rust:1.85` (engine deps require edition 2024), `COPY runtime`
  and `COPY docs` (crates `include_str!` them), `docs` removed from `.dockerignore`, and
  the service resolves `devices/` and schema dirs via `SYNAPSE_DEVICES_DIR` /
  `SYNAPSE_SCHEMA_DIR` (set in the image) instead of `parents[5]` at import.
- Vercel web at https://synapsest.vercel.app is Live and serves the new IDE. Two gotchas:
  "Skip deployments when no changes to root dir" MUST stay OFF (the WASM is built from
  `crates/`, outside `apps/web`, so Vercel skipped every build); and the install/build run
  via `apps/web/scripts/vercel-install.sh` + `vercel-build.sh` with a fixed
  `CARGO_HOME=/tmp/synapse-cargo` (not `$HOME/.cargo`, which does not exist on the builder).
- CI does not build the Next.js app; verify the web with `pnpm build:assets && pnpm build`
  locally (needs wasm-pack + the wasm32 target).

**For Martin:** `feat/martin-engine-ide` is merged into `main`; start new work from
`origin/main` (or `develop`), not the old `feat/engine-kernel` (abandoned, 99 behind).

Next: Phase H (AI assistant, Hell) is starting. Phase J (integration tests, bug hunt) is
the natural follow-up now that F/G are in. Hardware flashing batch still pending.

---
### Earlier handoff (2026-11-23): Phases D and E done in software

`main` = `develop` = `1df9c9f`, CI green, tags `phase-d-software` and `phase-e-software`.

Phase D (cell compiler) complete in software: crate `crates/neuron-cell` (manifests,
partitioner, link budgets `NE0701`, endpoints + Neuron Wire, watchdog, tags `NE0703`,
electrical `NE0801`, zones/mutex `NE0805`, cell `verify`, co-simulation, replay, dossier)
and `neuron cell check|build|sim|dossier` in `neuron-cli`. Open (D-HW): generic numbers
until session I1; not run on real devices (I4–I7); the bottling example does not build for
every device (C backend has no function blocks; `pick` is six-axis on a SCARA); robot
watchdog logic pending I6.

Phase E (services) complete in software, spec `.kiro/specs/core-services/`:
- E2 Core API in `services/core` (projects/versions/builds, compile runner, device
  catalog, rate limiter, guest mode, OpenAPI + generated `packages/sdk-ts`, Docker image).
- E3 auth (argon2 + JWT), RBAC matrix, service tokens, append-only audit log.
- E4 relay WS server implementing `spec/protocols/relay.md`, pairing, telemetry in plain
  Postgres, advisory E-STOP to twin/simulated only.
- E5 Edge Daemon `services/edge-daemon` with drivers (serial, Modbus TCP/RTU, S7, TCP,
  MQTT, CAN) tested against simulators, signed packages (Ed25519), command allowlist,
  deployment state machine, heartbeat/local E-STOP, LAN PWA. E5.12 OPC UA skipped
  (stretch); E5-HW pending I4–I7.
- E6 black box + calibration (synthetic numbers; E6-HW pending I1).
- E7 Alembic on deploy, `docs/deploy.md`, `tools/live-smoke.py` + scheduled Action,
  judge-path guest flow in `apps/web`, `docs/runbook.md` + uptime stub.

**Watch the Render deploy of E2.10.** `render.yaml` is now `runtime: docker`
(`services/core/Dockerfile`: a Rust stage builds `neuron-cli`, the Python stage runs the
API). The first Docker build on Render takes several minutes and had never run when this
was written; `/health` still answered the old python deploy at promote time. If the Docker
build fails or times out on Render, revert `render.yaml` to the previous `runtime: python`
(git history) or ship the fallback check/emit-only image (drop the Rust stage); the compile
runner degrades safely without the `neuron` binary. Set the new Render secrets
`SYNAPSE_JWT_SECRET`, `SYNAPSE_SIGNING_KEY`, `SYNAPSE_GUEST_IP_SALT` (listed `sync: false`).

Progress: 48 of 90 tasks (53%). Next phases not started: F and G (Martin: engine, twin,
web IDE, virtual lab, apps), H (AI, Hell), the hardware sessions I, then J and K.

Terminal (23 nov): foreground `cargo`/`uv`/`pnpm` with captured-then-filtered output
works; one heavy command at a time; never edit a file in the same tool batch as a command
that depends on it. CI gotchas this phase: gitleaks false positive on an Ed25519
`key.sign()` (added to `.gitleaksignore` by fingerprint); Modbus-RTU-over-pty tests are
unreliable on CI runners (now gated on `SYNAPSE_RTU_LOOPBACK`); a new `examples/` file must
be `neuron fmt`-clean and its parser/NIR goldens refreshed (`UPDATE_GOLDEN=1`).
## Tomorrow: hardware session (added 2026-11-23)

Plan and per-board commands in `docs/lab/session-plan.md`. Inventory: UNO R3, Mega 2560,
Pico, Pico 2 W, ESP32-S3, Nano 33 BLE Sense Rev2, Nano 33 IoT, UNO Q, Nucleo N6, RPi 5;
maybe an Artix and a Spartan FPGA.

Tonight three NEW boards were added with full chip models and bare-metal runtime ports
(commit `eb90bca`, CI green): `nano_33_ble_sense` (nRF52840), `nano_33_iot` (SAMD21G18A),
`uno_q` (STM32U585 MCU side). They load in the model, appear in `neuron targets`, and emit
C per board, but the C ports have NEVER been compiled with arm-none-eabi-gcc here and never
run on hardware — tomorrow is their first real build (expect to debug). GPIO + 1 ms tick
are the safe bet on all three; UART/edge are best-effort (SAMD21 UART+EIC are left out on
purpose). Unconfirmed pins are in each board `note` and in session-plan.md. Nucleo N6
(N657) stays `described` (check only, no runtime). RPi 5 is a `host` node (session I4),
not flashed. Spartan FPGA needs a `.fpga.toml` (give the exact part).

## Human actions still open (Hell)

Protect `main`/`develop` (Martin is a collaborator; accounts done). Watch the first
Render Docker deploy of `main` and set the three new `sync: false` secrets there
(`SYNAPSE_JWT_SECRET`, `SYNAPSE_SIGNING_KEY`, `SYNAPSE_GUEST_IP_SALT`). Create the Neon
`dev` branch (commands in `docs/deploy.md`). Set Render/Neon spending caps and an external
uptime-monitor account (E7-H). Session I1 (inventory, measurements) to replace the generic
timing numbers. G2 with the UNO. Independent spec review for `spec-v1.0`. Optionally revoke
the Neon MCP API key (id 3566976) now that cloud setup is done.

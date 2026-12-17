# Tasks: IDE shell and microcontroller workbench

Work stays local until Martin asks to push.

| Id | Task | Requirements | Status |
|---|---|---|---|
| W1 | Shell layout (activity bar, side, editor tabs, properties, bottom panel, status bar), keyboard focus | W-R1 | done (local, temporary layout for Figma) |
| W2 | Board picker from `targets/` (generated `public/targets/index.json`), simulation badge | W-R2 | done (local) |
| W3 | Pin configurator: functions, "use as", signal names, conflicts, reserved pins, problems panel | W-R3 | done (local) |
| W4 | Interactive 3D board: procedural model, hover and select pins, LED driven by the engine (blinker demo) | W-R4 | done (local); clicking buttons pending (no board lists buttons yet) |
| W5 | `next-intl` with `en` default and `es` messages | W-R9 | done (local); language switch pending (G1) |
| W6 | Monaco editor with the compiler WASM (check, format, hover) | W-R5 | done (local) |
| W7 | Build / Run: the user's program drives the 3D board and the twin | W-R6 | done for the 3D board LED (local); other outputs and the twin pending |
| W8 | Serial monitor with the program's UART output | W-R7 | partial: `LOG` events shown; UART bytes after F7 |
| W9 | Debugger panels | W-R8 | after F7 |
| W10 | Chip descriptions for MSPM0C1104 and the PIC (model to confirm) | — | combine phase (`targets/`, Hell) |
| W11 | Persist the layout and the pin assignments (local storage, then the project file) | W-R1 | todo |
| W12 | Martin's Blender board models in the 3D board: import step, hover/select pins, LEDs and output pins driven by the program, procedural fallback | W-R4 | done (local) |
| W13 | Remove the 3D board from the IDE: tabs are code and pinout (and I/O for PLC files); the run clock moves to the workbench; the board models stay in the lab bench | W-R4 v2, W-R6 v2 | done (2026-12-04) |

## Results of W1–W5 (2026-11-28, local)

`apps/web`: route `/ide` (`src/app/ide/page.tsx`), components in `src/components/ide/`
(`Workbench.tsx`, `PinView.tsx`, `Board3D.tsx`, `ide.module.css`), data helpers in
`src/lib/targets.ts`, build step `scripts/build-targets.mjs` (`pnpm build:targets`; reads
`targets/` with `smol-toml`, writes `public/targets/index.json`, git-ignored),
`next-intl` (`src/i18n/request.ts`, `messages/en.json`, `messages/es.json`, plugin in
`next.config.ts`, provider in `src/app/layout.tsx`). 14 boards and 12 chips load.
Typecheck, lint (0 warnings) and build green; `/ide` and `/lab` are static pages;
served by `next start`. Not checked by the agent: the picture in a browser.

Found: several board descriptions list only a few pins (`nano_33_iot` 3,
`uno_q` 3, `frdm_kl43z` 4, `ek_tm4c123gxl` 6, `nano_33_ble_sense` 6); the workbench
shows what `targets/` contains. Completing them is combine-phase work with Hell.

## Results of W6–W8 (2026-11-28, local)

- `src/components/ide/CodeEditor.tsx`: Monaco served locally from `/monaco/vs` (copied by
  `pnpm build:engine`, so it works offline), Neuron highlighting
  (`neuronLanguage.ts`, keywords from the VS Code grammar), diagnostics from the compiler
  WASM after 300 ms without typing, hover, format (Shift+Alt+F).
- `src/compiler/client.ts`: typed wrapper over Hell's `neuron-wasm` (built by
  `pnpm build:engine`, copied to `public/compiler/`; his code is not changed).
- `src/lib/program.ts`: starting program per board (blink, in canonical format), keeps
  the `on <board>` line in step with the board picker, finds the io that drives the
  on-board LED (interim, from the `io` lines; NIR binding when combined), plays a run.
- Run: checks for errors first, runs 10 s in the interpreter, shows the trace in Output,
  `LOG` events in the serial monitor, and plays the LED on the 3D board in real time.
- Verified in Node with the same web package: the template checks clean (lint `NL0402`
  only), a typo gives `NE0101` at 5:3, the LED toggles at 0, 500, 1000, 1500, 2000 ms,
  the XIAO ESP32-S3 variant checks; typecheck, lint, build green; the server delivers
  `/ide`, Monaco, the compiler (3.4 MB) and the engine (0.8 MB).
- Not checked by the agent: the editor in a real browser.
## Results of W12 (2026-12-03, local)

- `scripts/build-models.mjs` (`pnpm build:models`, part of `build:assets`): reads the
  models folder from `SYNAPSE_MODELS_DIR` or `apps/web/.env.local` (git-ignored), and for
  each `pinout.json` (format `synapse-pinout`) writes `public/models/<board>.glb`
  (gltf-transform: textures at most 2048 px, WebP via `EXT_texture_webp`; names and
  geometry untouched) and `<board>.pinout.json`. 8 models: 39 MB -> 10.4 MB.
- `src/components/ide/ModelBoard.tsx`: loads the model, hover shows the pin's name and use
  (plain words unless technical details are on), click selects it (aliases such as SDA
  select A4), LEDs light from their chip pin, output pins glow orange while on.
  `Board3D` falls back to the procedural board when a board has no model.
- `Playback.pinOf` (every digital output -> chip pin) replaces the single LED io for the
  model path; 3 new tests (21 web tests).
- Pinout check against `targets/`: no chip-pin mismatch on the 6 boards that are in
  `targets/`; differences are board facts (Pico GP23–25/29 are internal; Nano A6/A7 are
  missing in `targets/`, combine phase). Nexys A7 (FPGA) and Raspberry Pi 5 (host) are
  imported but used later by their workbenches.
- Open: whether the optimized models are committed to the repo or stored with Git LFS
  (decide with Hell at upload).
- [x] W14 Rail and plain-text files (W-R11): the Files/Devices rail works without a project, every project file opens in the editor (plain text, generated JSON read only), duplicate panel titles removed

## Results of W14 (2026-12-04)

- **Found:** without a project the rail buttons changed their pressed state but the panel always showed the boards; opening 
euron.toml or any system.*.json left a black, empty editor (the editor only drew .neuron files); the panel showed "Explorer" and "Devices" twice.
- **Done:** the rail picks the panel in both modes; CodeEditor has a plain mode (no Neuron checks, clears the Problems list); the lab's JSON files are read only with a "Generated, read only" badge.
- **Checked in the browser:** a lab-created project opened in the editor, each file opened and showed its text, going back to rduino.neuron restored the Neuron colours; without a project Files and Devices switch the panel.
- **Open:** the status bar and the Properties panel say "Select a pin or a board" on text files; the editor has no file-name tab yet (next, with the code bar).

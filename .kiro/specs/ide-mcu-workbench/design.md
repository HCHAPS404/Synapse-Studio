# Design: IDE shell and microcontroller workbench

## D-1 Desktop (Qt) and web share one UI (proposal, to confirm with Hell)

The Qt desktop app hosts the same web IDE in a `QWebEngineView` and adds a native layer:

| Layer | Web (browser) | Desktop (Qt) |
|---|---|---|
| UI (shell, workbenches, 3D) | Next.js app | the same app, embedded |
| Engine and compiler | WASM | native Rust (same crates, same state hashes) or WASM |
| Real hardware | Edge Daemon over the network | USB/serial flashing, serial monitor, vendor toolchains on the PC (avr-gcc, arm-gcc, ESP-IDF, the PIC compiler), embedded daemon |
| Offline | PWA | always |

Why: one UI to design in Figma and to maintain; desktop-only features are exactly the
ones a browser cannot do (USB, local compilers). The alternative, a native Qt Widgets/QML
UI, means building every workbench twice. Cost of the proposal: Qt WebEngine is large
(it embeds Chromium) and the native layer needs a small bridge (`QWebChannel`) for
flashing and serial.

## Data

Board and chip data come from `targets/*.toml` (read-only). A build script converts them
to JSON for the browser (`public/targets/index.json`), the same way the engine and scenes
are copied today.

## 3D board

Procedural geometry from the board data: PCB box sized by the header count, header pins
as small boxes at 2.54 mm pitch labelled with the board pin names, a chip block, the LED
from `[leds]`, buttons as cylinders. No vendor CAD (product rule). Martin can later
replace pieces with his own generic glTF models made in Blender or Figma-exported
textures. Raycasting gives hover and click; pin signals come from the engine.

## Layout (temporary, to be redesigned in Figma)

```
┌──┬──────────────┬───────────────────────────────┬─────────────┐
│A │ Side panel   │ Editor / Pin view / 3D board   │ Properties  │
│c │ (project,    │ (tabs)                         │ (selected   │
│t │  boards,     │                                │  pin, board)│
│i │  pins)       │                                │             │
│v ├──────────────┴───────────────────────────────┴─────────────┤
│  │ Output · Problems · Serial monitor                           │
├──┴───────────────────────────────────────────────────────────────┤
│ Status: board · simulated · port · time                          │
└──────────────────────────────────────────────────────────────────┘
```

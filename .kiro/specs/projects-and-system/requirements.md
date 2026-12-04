# Requirements: projects, folders and multi-device systems (Phase G2/G6)

Status: DRAFT v0.1 (2026-11-28). Owner: Martin. Reviewer: Hell. Inspiration (workflow
only, nothing copied): the project/workspace model of PSoC Creator and ModusToolbox, the
schematic and project tree of Altium Designer and OrCAD, the device tree of TIA Portal.

## Goal

A person creates their own project, chooses at creation time which devices it uses (one
or many: microcontroller boards, PLCs, FPGAs, robots, hosts), organises files in folders,
programs every device in its workbench, and connects the devices in a **system diagram**
(the lab). Communication between devices is the strong point of the product: links are
drawn as wires between device ports and become the `cell` file that Hell's cell
compiler checks and co-simulates.

## Project format (same files as the repository and the CLI)

```
<project>/
  neuron.toml                 package manifest ([package] name, version, edition)
  system.neuron               the cell: devices, places, links, tags (only with 2+ devices)
  system.layout.json          diagram positions (kept apart from the code, as in the repo)
  src/<device>.neuron         one module per device, in that device's dialect
  <any folders the user adds>
```

## Requirements

| Id | Requirement | Acceptance |
|---|---|---|
| P-R1 | Projects stored in the browser (IndexedDB), no login: list, create, open, rename, duplicate, delete (with confirmation) | a project survives a reload; deleting asks first |
| P-R2 | New-project wizard: name, template (blank, blink, multi-device system), devices chosen from a catalogue grouped by kind (boards from `targets/`, PLCs, FPGAs, robots, hosts from `devices/`), each with an id the user can edit | creating "line" with an UNO and a PLC gives `neuron.toml`, `src/uno.neuron`, `src/plc.neuron`, `system.neuron`, `system.layout.json` |
| P-R3 | Explorer: folder tree; new file, new folder, rename, delete, move by drag; open a file in the editor; autosave | a file moved into a folder keeps its text |
| P-R4 | Devices panel: add or remove a device after creation; each device opens its workbench (MCU today; PLC, FPGA, robot later) | adding an ESP32 writes `src/esp32.neuron` and a `device` line in the cell |
| P-R5 | Export as a `.zip` folder and import a `.zip`, so a project opens in the CLI (`neuron check`) and fits in git | export then import gives the same files |
| P-R6 | System diagram (lab): devices as blocks with their ports, drag to place, draw a wire between two ports to create a link with medium (from `devices/media`), period and latency budget; pan, zoom, snap to grid, minimap; the diagram writes `system.neuron` and `system.layout.json` | drawing UNO.ready → PLC.start over Modbus TCP writes `link uno.ready -> plc.start via modbus_tcp every 20 ms within 50 ms` |
| P-R7 | The compiler WASM checks every file; problems from all files in one Problems panel | an error in `src/plc.neuron` shows with its file |
| P-R8 | System simulation in the lab with **our own simulator**: each device program runs in the interpreter, in link order; outputs are delivered to the next device's inputs with the link timing; wires and ports show live values; links over their budget, failing devices and loops are reported in plain words | an UNO blinking into a PLC latch starts the motor 20 ms after the LED (link every 20 ms); a 10 ms budget on that link is reported as too slow |
| P-R8b | Full co-simulation with feedback loops, Hell's cell checks (`NE0701`, `NE0805`) and the 3D twin of the whole system | combine phase |
| P-R11 | Electronic components in the lab (LED, push button, switch, potentiometer, buzzer) stored in `system.parts.json`, wired to device pins; during a simulation the user presses, toggles and turns them, and the system re-runs deterministically with every action so far | a button wired to an UNO input toggles the UNO LED on each press, checked with the real compiler |
| P-R12 | PLC workbench I/O monitor: I/O table (name, address, direction, state), switch and force inputs while the program runs, rungs with energised state | the starter latch: start on → motor ON, stop on → motor OFF |
| P-R10 | **Simple by default**: a beginner sees only what they need (friendly board names, plain pin uses, a short run summary, speed presets for links); a "Show technical details" switch, remembered in the browser, shows chip data, raw function names, traces, hashes and the system file | with the switch off, no chip pin, trust level, state hash or system file text is shown |
| P-R9 | Cloud projects with versions (Core API, Hell's E2) | combine phase |

## Non-goals here

Real flashing (desktop, G7). Vendor project import (PSoC, Vivado, TIA): later, through
Hell's importers.

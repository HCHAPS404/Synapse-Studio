# Requirements: the 3D lab bench

Status: v0.1 implemented, review pending (2026-12-04). Owner: Martin. Reviewer: Hell. Roadmap: F8.2 (free
builder), G6 (virtual lab). Builds on `projects-and-system` (P-R6 diagram, P-R11 parts).

The lab becomes a simulator on a 3D workbench: the user takes any device we have
(boards, PLCs, robots, host computers) and any peripheral (buttons, switches, knobs,
LEDs, buzzers, relays, motors, sensors) from a library, places it on the bench, wires
it to a pin and runs the system. The system diagram stays as a second view of the same
project: both edit the same files.

| Id | Requirement | Acceptance |
|---|---|---|
| B-R1 | `/lab?project=<id>` opens the 3D bench by default, with a switch to the diagram; the choice is in the URL (`view=diagram`) | both views show the same devices, parts and wires |
| B-R2 | Library of everything: every board of `targets/`, the PLC, robot and host manifests, inputs (button, switch, potentiometer, limit switch), outputs (LED, buzzer, relay, DC motor) and sensors (temperature, light, distance); search; click or drag onto the bench to add | dragging an LED onto the bench adds it where it is dropped |
| B-R3 | 3D models: boards use Martin's model when there is one, otherwise a generic board; other devices and parts are generic models (no vendor marks) at a readable scale | every library item has a model |
| B-R3 v2 | (2026-12-04, Martin) Devices with a model of their own are drawn with it: the generic SCARA with Martin's four-axis 400 mm SCARA arm, the Yaskawa MP2600iec (training cell) with Martin's servo training bench, the Raspberry Pi 5 with its board model. Models are imported by `build-models.mjs` into `public/models/devices.json` only after a check for third-party marks. Other PLCs and robots keep the generic models. The bench is 1.6 × 0.8 m and the layout uses each model's footprint | adding the SCARA and the MP2600iec shows Martin's models side by side without overlap |
| B-R6 v2 | (2026-12-04, Martin) A PLC bench's own panel works in the run: each program input sits on the switch of its address (`%I0.0` → switch I1), each output on its lamp (`%Q0.0` → lamp O1); other ports plug into the terminal strip. Clicking a switch on the 3D panel, or its button in the inspector, flips that input; lamps light while their output is on | on the default PLC program, flipping I1 (start) lights O1 (motor) and flipping I2 (stop) turns it off |
| B-R4 | Place: select, drag on the bench, rotate (R or buttons), remove (Delete) parts; positions saved in `system.bench.json` | a reload keeps the layout |
| B-R5 | Wire: the inspector connects a part to a device pin; a pin without an `io` line gets one with the role the part needs (button → input with pull-up, LED → output, sensor → analog input), so the code and the bench agree. Wires are drawn as cables to the pin on the board model when it has one | wiring a button to D2 adds `io button: gpio.input(pull: up) @ D2` |
| B-R6 | Run: the same system simulator as the diagram (devices in the reference interpreter, parts as scenario inputs). During the run: click buttons, flip switches and limit switches; set the knob and the environment of each sensor (°C, lux, cm) with sliders; LEDs, buzzers, relays and motors follow their pin; live cables show their signal | pressing a wired button changes the program's output in the run |
| B-R7 | Sensors convert their environment to the code an Arduino-class 10-bit ADC reads: temperature 10 mV/°C on 5 V; light and distance linear over their range | 25 °C → 51; property tests on the conversions |
| B-R8 | `/lab` without a project keeps the demo scenes and offers "New bench", which creates an empty project and opens it | one click from the lab to an empty bench |
| B-R9 | Accessibility: every action of the 3D view has a keyboard or panel equivalent (add from the library list, move with arrow keys, rotate, remove, wire, run controls) | the bench is usable without a mouse |

Out of scope now: physics between parts on the bench (they do not collide or fall),
breadboards and individual jumper routing, the engine models of the sensor bench inside
user projects (co-simulation, P-R8b), robot motion from the program.

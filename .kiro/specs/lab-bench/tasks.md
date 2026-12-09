# Tasks: the 3D lab bench

- [x] LB1 `lib/bench.ts`: layout file, library, sensor conversions, part roles; new part kinds; tests (B-R4, B-R7)
- [x] LB2 3D bench view: library, placement (drag, rotate, remove), models, cables (B-R2, B-R3, B-R4)
- [x] LB3 Inspector wiring with `io` line creation (B-R5)
- [x] LB4 Run on the bench: controls, sensor environment, live outputs (B-R6)
- [x] LB5 View switch with the diagram; "New bench" from `/lab`; messages en/es (B-R1, B-R8)
- [x] LB6 Checks and screenshots; kiro-log, roadmap (B-R9)
- [x] LB7 Martin's SCARA arm and PLC training bench on the bench; panel switches and lamps in the run; 1.6 × 0.8 m bench with a size-aware layout (B-R3 v2, B-R6 v2)

## Results (2026-12-04)

- **LB1.** A 1.0 × 0.6 m bench. New items take the first free spot by footprint
  (devices 130 mm in rows at the back, parts 50 mm in rows in front, left to right).
  Properties: footprints never overlap and stay on the table (up to 8 devices and 24
  parts); positions survive save and load; 25 °C reads 51; codes are monotonic and in
  0..1023.
- **LB2.** The camera frames everything on load, after a click-add and with F or the
  toolbar button (a drop keeps the camera). The orbit controls stop at once on a grab,
  because they see the same pointerdown before React renders. Board GLBs are centred on
  their spot, and the pin anchors move with them. A board shows a footprint while its
  model loads. The generic robot is folded inside its footprint.
- **LB3.** Checked in the browser: a button on D2 writes
  `io button: gpio.input(pull: up) @ D2`; an LED on D13 reuses `led`; a temperature
  sensor gets `A0`; a relay on a PLC lists only its outputs (`motor`).
- **LB4.** Real-compiler tests: a button press toggles an LED, and a temperature over
  30 °C switches a fan. In the browser, the run had no errors and the blink LED glowed.
  Only digital-high cables light; analog levels show on the part and in the inspector.
- **LB5.** The diagram view shows the same devices, parts and wires. Part blocks are laid
  out four per row. en and es have the same keys.
- **LB6.** 131 web tests, typecheck, lint and `next build` are green.
- **Open.** Parts have no physics. The robot and the PLC use generic models. Sensors are
  values the user sets (no co-simulation with the engine models). Each part has one
  signal cable. A bench run with a program that reads the button was not clicked through
  in the browser; the integration test covers that path.

## Results of LB7 (2026-12-04)

- **Done:**
  - `build-models.mjs` imports `scara_400` (for `generic_scara`) and `servo_bench`
    (for `yaskawa_mp2600iec`) into `public/models/` plus `devices.json`. Both were
    checked for third-party marks: no logos or maker names; the plate labels are
    generic English and the HMI picture is generic.
  - `develop` is merged into this branch, so the MP2600iec manifest and the committed
    models are here too.
  - New code: `loadDeviceModels`, `portNodes`, `withPanelInputs`, the size-aware
    `placeAll`, `GlbDevice`/`DeviceRig`, panel switches in the 3D view and in the
    inspector, and the en/es messages.
  - Footprints are measured from each `.glb` at rest (the arm with its conduit is
    0.858 × 0.14 m, the bench 0.496 × 0.483 m). The first estimate from the JSON
    (0.49 m) let the arm reach over the bench in the browser.
  - Unlit lamps are a dark lens; lit ones glow.
  - 134 web tests, typecheck and lint are green, including a property test with two big
    devices and a case with the real arm, the bench, 3 boards and 10 parts.
- **Checked in the browser:** the MP2600iec, the SCARA and an Uno sit side by side. On
  the default PLC program, Run and then flipping `start` (switch I1) turned `motor`
  (lamp O1) on, with no run errors.
- **Open:**
  - The arm does not move with the program (out of scope).
  - The generic IEC and S7 PLCs and the 6-axis robot keep their generic models.
  - The toggle direction and the lamp glow are only checked at full-bench zoom.

- [x] LB8 /lab is the blank workspace (B-R8 v2): it opens on an empty bench kept by this browser, with New workspace, Demo scenes and the Diagram view of the same project

## Results of LB8 (2026-12-04)

- **Done:**
  - lib/labSpace.ts keeps one workspace project (`synapse.lab.space`) and creates a new one when none exists.
  - LabSpace replaces the URL with that project.
  - The demo scenes moved to `/lab?demo=1`; their button now says "Blank workspace".
  - The bench toolbar has "New workspace" and "Demo scenes".
- **Checked in the browser:**
  - `/lab` opens the empty bench.
  - Uno, button and LED added, then `/lab` reopened: they were kept.
  - Diagram view opens on the same project.
  - New workspace opens an empty one; Demo scenes opens `?demo=1`.
  - The mat, table and grid read against the canvas in dark mode.
- **Open:** the bench and the diagram are two views, one at a time; they do not share a
  running simulation, so Run is pressed in each. Showing both at once needs the run state
  lifted out of the two components.

- [x] LB9 Free navigation of the bench (B-R10): left-drag pans, right-drag or Shift + drag turns, wheel zooms to the pointer, W A S D and arrows pan, double-click centres on an item, the target stays over the table
- [x] LB10 PLC bench with every panel port (B-R11): 15 switches, ON and OFF buttons and 11 lamps as ports of the starter program; clicks on the 3D panel and in the inspector
- [x] LB11 The arm moves with its program (B-R12): four-axis starter program, MOVE events to joint poses, arm model follows them; the IDE edits and runs robot, PLC and host files

## Results of LB9 to LB11 (2026-12-09)

- **Navigation:** checked with real mouse drags: dragging the empty bench moves the view and W A S D pan it. Not checked with a touch screen or a trackpad (the touch mapping is written, one finger pans, two dolly and turn).
- **PLC:** the starter program of the MP2600iec has `i1`..`i15`, `btn_on`, `btn_off` and `o1`..`o11`. Against the real compiler: no diagnostics; switch 1 lights lamp 1; ON and OFF latch lamp 11. The 3D lamps glow and the buttons light while pressed. In the browser the panel lists all 17 inputs and 11 lamps and ON lit lamp 11. Analog ports (the panel has an analog input and output) are not in the program yet.
- **Arm:** the SCARA starter runs home, to a point and back; the arm turns in the lab (checked at 0.1 s and 2.6 s of a run). The interpreter gives one MOVE per statement with a fixed 1 s duration and no trajectory, so speed, acceleration and blend do not change the motion; xyz targets use a closed-form inverse kinematics of the two links.
- **IDE:** a robot, PLC or host file had no code editor and no Run in a project (both needed a board). Now they have both; a robot run lists its moves in the Output.
- **Tests:** 155 web tests (property tests for the pose, the migration and the layout; real-compiler tests for the arm and the PLC program), typecheck, lint, en/es keys equal.

- [x] LB12 Props (B-R13): Box, Cylinder and Sphere in the library with editable shape and dimensions, kept in `sources/system.props.json`; placed, moved, rotated and removed like parts; ignored by the diagram and the simulator

## Results of LB12 (2026-12-04)

- **Done:** `lib/props.ts` (shape rules, tolerant parse, canonical text, add, update, remove), `PROPS = sources/system.props.json`, a "Props" group in the library (Box, Cylinder, Sphere), `PropModel` in the scene, a prop inspector with a shape switch and one field per dimension (applied on Enter or blur, kept between 5 and 200 mm), removal with Delete. `clampItem` and `moveItem` take the half extent, so a resized or moved prop stays whole on the table.
- **Checked in the browser:** a Cylinder added, set to 60 mm diameter and 120 mm height, a Box set to 100 × 40 × 30 mm; after a reload both were still on the bench with their sizes.
- **Tests:** 161 web tests (6 new for props, property-based), typecheck, lint, en/es keys equal.
- **Open:** the arm does not pick the prop yet (gripper signal and attach on contact), props have no colour choice, and the Diagram and the zip export were not exercised with props (the file sits under `sources/`, which the zip already carries).

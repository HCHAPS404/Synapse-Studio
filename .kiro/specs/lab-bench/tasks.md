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

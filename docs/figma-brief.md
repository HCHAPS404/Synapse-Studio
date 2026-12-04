# Figma brief for Martin

What to design so the code can follow it. The working pages today (temporary look) are
`/projects`, `/ide?project=…` and `/lab?project=…`; take screenshots of them as a
starting point. Everything must be **generic**: no vendor logos, icons, colours or screen
copies (PSoC, Altium, OrCAD, TIA Portal, Vivado inspire the workflow only).

## 1. Foundations (design tokens) — first, everything else uses them

| Token group | What to define | Notes |
|---|---|---|
| Colour | background levels (app, panel, raised, overlay), text (primary, secondary, disabled), border, accent, focus ring, success, warning, error, info | dark theme first, light theme second. Contrast at least 4.5:1 for text (WCAG AA) |
| Signal colours | on / off / fault / forced / unknown, and one colour per device kind (MCU, PLC, FPGA, robot, host) | colour-blind safe (the code uses the Okabe–Ito palette now); never meaning by colour alone, add an icon or text |
| Type | UI font, code font, sizes (11, 12, 13, 14, 16, 20, 24), weights, line heights | the editor uses a monospace font |
| Spacing | 4 px grid: 4, 8, 12, 16, 24, 32 | |
| Radius, shadow, borders | small (4), medium (8), large (12) | |
| Icons | one generic icon set (outline), 16 and 20 px | name them by meaning (run, stop, add-file, add-folder, device-mcu…) |

Name the tokens like `color/bg/panel`, `color/text/secondary`, `space/8`: I convert them
into CSS variables with the same names. Use Figma **Variables** with two modes, `dark`
and `light`.

## 2. Components (with their states: default, hover, focus, pressed, disabled, error)

Buttons (primary, secondary, ghost, icon), text field, select, checkbox, radio, tabs,
tree item (file, folder open/closed, selected, drop target), list item, badge (firmware
simulated / program simulated), tooltip, dialog, toast, status-bar item, panel header with
actions, splitter.

Workbench-specific: **device block** for the system diagram (title, kind colour, type,
input ports on the left, output ports on the right, selected state), **link wire** with its
label (medium · period · budget), **port handle**, **pin row** of the pin configurator
(normal, assigned, conflict, reserved), **board card** of the board picker.

## 3. Screens (frames at 1440×900; also check 1280×800)

1. **Start page `/projects`**: recent projects as cards, New project, Import.
2. **New-project wizard**: name, template, device catalogue by kind, chosen devices with
   editable names, Create. One frame per step if you prefer a stepped wizard.
3. **IDE shell `/ide`**: activity bar, explorer with folders and devices, editor tabs,
   properties, bottom panel (Output, Problems, Serial), status bar.
4. **Microcontroller workbench**: code tab, pin configurator tab, 3D board tab, with Run.
5. **System diagram `/lab?project=…`**: canvas with devices and links, side panel with
   the link list and the system file, the "new link" dialog.
6. **Virtual lab (3D twin)**: scene view, play / pause / rewind, signal panel.
7. **Empty states and errors**: no projects, project not found, compile errors.

Later (no rush): PLC, FPGA and robot workbenches; the Android remote screens (cells,
telemetry, supplementary E-STOP) at 412×915.

## 4. How to hand it over

- Share the file link with view access, or export the frames as PNG and the tokens as
  JSON (a Variables export plugin), and put the exports in `docs/assets/figma/`.
- Keep layer names in English and meaningful (`explorer/tree-item/selected`).
- Mark anything that is a new behaviour (not only a new look) with a comment, so it goes
  into a spec first.

## 5. Blender models (the 3D boards and devices)

Export `.glb`, real size in metres, Y up, origin at the board centre, under 2 MB each.
Name the pin objects after the board labels (`D13`, `A0`, `GPIO21`) and the LED objects
`led_<name>`, so hover, click and lighting keep working. Generic shapes only, no logos
or printed brand names.

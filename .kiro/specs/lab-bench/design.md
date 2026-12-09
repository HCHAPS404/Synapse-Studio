# Design: the 3D lab bench

- **Files.** `system.bench.json` `{version: 1, items: {<id>: {x, z, rot}}}` in metres on
  the bench (x right, z towards the user) and degrees about the vertical. Devices and
  parts are keyed by id; an item without a position gets a free spot (devices at the
  back, parts at the front). Parts and wires stay in `system.parts.json` (P-R11), links
  in `system.neuron`, so the diagram keeps working unchanged.
- **Parts.** `PartKind` gains `limit` (digital source), `temp`, `light`, `distance`
  (analog sources set by an environment value), `relay` and `motor` (driven). A sensor
  action stores the ADC code the program reads; the bench shows the environment value.
- **Wiring.** The inspector lists the device's pins (board pins with their `io` name
  when used). Choosing a pin without an `io` line writes one with `setIo` (pin
  configurator, W-R3 v2) and wires the part to that port.
- **View.** React Three Fiber: a bench table, items as GLB boards (`loadBoardModel`) or
  generic meshes, cables as tubes along a raised curve from the part to the board pin
  (`pin_<label>` node of the model) or the device centre. Dragging raycasts the bench
  plane; the orbit controls pause while dragging (disabled in the grab handler itself).
- **Device models (B-R3 v2, B-R6 v2).** `public/models/devices.json` maps a device
  manifest to a model `{id, kind, glb, size, inputs, outputs, plug}`. `portNodes` puts
  each port on a switch or lamp node. A panel input is an action `<device>/<port>`;
  `withPanelInputs` adds these actions to the device's scenario. `DeviceRig`
  (`models.tsx`) gives each lamp its own material and rotates a toggle 44° about its
  local x.
- **Scale and camera.** The bench is 1.6 × 0.8 m with a 5 cm grid. Footprints are
  130 mm for boards, 50 mm for parts (30 mm module plates), and the model size for
  devices with their own model. The layout scans the table in 2 cm steps for the first
  free spot: devices from the back, middle outwards; parts in front, left to right.
  The camera frames the bounding box of all items from the front, about 50° above the
  bench: on load, after a click-add, and on F or the toolbar button.
- **Run.** `simulateSystem` for 30 s, played in real time; each action re-runs from the
  start with all actions (as the diagram does).
- **Props (B-R13).** `sources/system.props.json` `{version: 1, props: [{id, shape, w, d, h}]}`
  with sizes in whole millimetres; `lib/props.ts` parses it tolerantly and normalises the
  shape: a cylinder has `d = w` (the diameter) and a sphere `d = h = w`. Positions stay in
  `system.bench.json` with the other items, and props are laid out like parts (in front).
  They are not a `PartKind`, so `system.parts.json`, the diagram and the simulator never
  see them. The model sits on the bench top (`y = h / 2`), is drawn in a token colour and
  has a selection outline like other items. A move or a resize keeps the whole footprint
  on the table (`clampItem` takes the half extent).
- **Components.** `lib/bench.ts` (layout, library, conversions, roles),
  `components/lab/bench/BenchView.tsx` (page), `BenchScene.tsx` (canvas),
  `models.tsx` (meshes), `bench.module.css`; `system/LabFromQuery.tsx` switches views.

# Requirements: Yaskawa training cell characterization (session I5/I6)

Status: draft, 2026-11-23. Parent specs: `neuron-cell` (Phase D), `neuron-translate`
(Phase C, `yaskawa` ST profile). This spec characterizes one physical bench cell so
Neuron can target it: emit the controller program, export the HMI tag list, and
simulate the whole cell in the twin. It does not claim any safety certification; the
hardwired E-STOP on the panel is the authority.

## The physical cell (observed 2026-11-23)

A training rig, all parts on one panel, connected to a PC by Ethernet.

| Element | Bench marking | Role in the cell |
|---|---|---|
| Controller | Yaskawa **MP2600iec** | The "PLC": IEC 61131-3 machine controller (MotionWorks IEC). Holds the logic/motion program and commands the drive. Ports CN11A/CN11B (Ethernet), CN3, CN7 (USB/serial), boot DIP STOP/SUP/INIT/CONFIG/E-INIT/DHCP. |
| Servo drive | Yaskawa **SGDV-1R6AE1A** (200 V) | Servopack (Sigma-V), ~1.6 A / ~200 W class, analog +/-10 V and pulse+direction command, no field bus on this variant. Commanded by the controller. |
| Motor | **CGM** servomotor | Single axis, encoder feedback to the drive. Nameplate ratings unknown. |
| HMI | **Weintek** touch panel | Operator screen (EasyBuilder Pro). Talks to the controller over Ethernet (assume Modbus TCP 502 until confirmed). Panel ports: HMI Ethernet, HMI RS232/485. |
| Field I/O | **Advantech USB-4750** + terminal block | Digital I/O: inputs I-1..I-15 (switches), digital outputs on CN1/CN13, green push buttons. |

Topology: `MP2600iec` --command--> `SGDV servopack` --drive--> `CGM motor`; `Weintek HMI`
<--Ethernet--> `MP2600iec`; field I/O through the USB-4750.

Device manifest (generic, no vendor data): `devices/plcs/yaskawa_mp2600iec.toml`, a
loadable `plc` manifest (vendor class `iec_st`, `yaskawa` ST profile), registered in the
built-in library. The SGDV servopack, the CGM motor and the Weintek HMI are **not**
manifests: the manifest schema (`crates/neuron-cell/src/manifest.rs`) has only the kinds
`plc`, `mcu`, `fpga`, `robot`, `host`, with no `drive`, `motor` or `hmi`. They are the
controller's motion axis and its operator screen, described in this spec and in
`docs/lab/yaskawa-cell.md`, and modelled in the cell as the controller's tags and links.
Cell example: `examples/corpus/cell/x05_yaskawa_cell.neuron`.

## Scope and non-goals

- In scope: a generic model of the cell; emitting the controller program with the
  `yaskawa` ST profile; exporting a Modbus tag list for the HMI; simulating the cell in
  the twin with placeholder timing.
- Out of scope / human-only (session I5/I6): running MotionWorks IEC (not available on
  the bench), flashing the controller, enabling the servo, any motion. These are
  hardware-session steps the human runs, with the motor decoupled and the E-STOP ready.
- Not copied: no vendor manual, datasheet, Pn table or CAD. Pn parameters are modelled
  as functions with attribution; models are generic; vendor names are descriptive only.

## Requirements

| Id | Requirement | Acceptance |
|---|---|---|
| Y-R1 | A generic `plc` manifest describes the MP2600iec controller and loads in the device library. The drive, motor and HMI are documented (no manifest kind exists for them). | `Library::builtin()` lists `yaskawa_mp2600iec`; it carries `trust = "generic"` and a `note` pointing to session I5. `directory_loading_matches_the_embedded_files` stays green. |
| Y-R2 | A `cell` file (`examples/corpus/cell/x05_yaskawa_cell.neuron`) places the controller and declares the field-I/O and HMI tags it exposes. | `neuron check` passes; the file is `neuron fmt`-clean and its parser/NIR goldens are refreshed. A later HW task adds links once the second endpoint is confirmed. |
| Y-R3 | Neuron emits the controller program with the `yaskawa` profile (GlobalVars.st + programs + NeuronLib.st). | `neuron emit st --profile yaskawa` on the cell's control module produces the three artifacts; `neuron import st` + `neuron check` round-trips them. |
| Y-R4 | Neuron exports a Modbus holding-register tag list for the HMI from the controller's tags. | A tag-list artifact (CSV/JSON) maps each HMI-visible tag to a holding-register address; documented in `docs/lab/`. |
| Y-R5 | A read-only discovery procedure documents how the human confirms IPs, open ports and the Modbus map without writing to any device or enabling the servo. | `tools/lab/discover-cell.ps1` runs read-only; the procedure and expected fields are in `docs/lab/yaskawa-cell.md`. |
| Y-R6 | The cell simulates end to end in the twin with placeholder timing and a safe-state on lost link. | Co-simulation/replay runs; losing the controller<->drive link drives the modelled drive to its safe state. |
| Y-R7 (HW) | Session I5/I6: confirm IP/firmware, HMI model and register base, motor nameplate, drive display state, and the USB-4750 I/O map; a safe decoupled jog. | Human-run; results recorded back into the manifests and this spec. Pending until the session. |

## Open questions for the human (confirm on the bench)

1. MP2600iec IP and firmware; is MotionWorks IEC available anywhere, or do we only read
   over the network?
2. Weintek exact model, its IP, and the protocol/register base it uses to the controller.
3. CGM motor nameplate: rated torque, rated/peak speed, encoder type and resolution,
   holding brake yes/no.
4. SGDV display state digit (ready / base-block / alarm?).
5. USB-4750: which DI/DO are used (I-1..I-15) and what each maps to (button/switch/lamp).
6. Is the motor shaft free or coupled to a load? (decides if a jog test is safe).

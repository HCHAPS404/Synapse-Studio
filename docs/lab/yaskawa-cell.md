# Yaskawa training cell — characterization and adaptation

Bench rig connected to a PC by Ethernet. This note records what the cell is, how Neuron
targets it, and the read-only procedure the human runs on the bench. Spec:
`.kiro/specs/yaskawa-cell/`. Nothing here is a safety claim; the hardwired E-STOP on the
panel is the authority.

## What is in the cell

| Part | Marking | Role | Modelled as |
|---|---|---|---|
| Controller | Yaskawa MP2600iec | IEC 61131-3 machine controller (the "PLC") | `devices/plcs/yaskawa_mp2600iec.toml` (`plc` manifest) |
| Drive | Yaskawa SGDV-1R6AE1A (200 V) | Sigma-V servopack, ~200 W, analog/pulse command | documented here (no `drive` kind in the schema) |
| Motor | CGM servomotor | Single axis, encoder feedback | documented here (no `motor` kind) |
| HMI | Weintek touch panel | Operator screen, Ethernet (Modbus TCP) | documented here; Modbus tag list exported for EasyBuilder Pro |
| Field I/O | Advantech USB-4750 | Digital I/O (switches I-1..I-15, buttons, lamps) | controller tags in `examples/corpus/cell/x05_yaskawa_cell.neuron` |

The SGDV-1R6AE1A is a **drive**, not a PLC and not the HMI: it receives a motion command
(pulse+direction or analog +/-10 V) from the MP2600iec and drives the CGM motor. The
Weintek panel is the HMI and is programmed with EasyBuilder Pro (a vendor tool, not in
this repo). Neuron does not generate the HMI project; it exports a Modbus tag list the
panel reads.

## Read-only discovery (human runs this)

The agent does not touch the cell network. Run the discovery script on the PC that sits
on the cell LAN, with the **servomotor decoupled or the servo not enabled**, and paste
the output back.

```powershell
# find your own IP / subnet first
ipconfig

# probe one device (connect scan only, no writes)
pwsh -File tools/lab/discover-cell.ps1 -Target <controller-ip>

# if Modbus (502) is open, confirm the register map with a read-only read
pwsh -File tools/lab/discover-cell.ps1 -Target <controller-ip> -ReadModbus -ModbusStart 0 -ModbusCount 16

# repeat for the HMI
pwsh -File tools/lab/discover-cell.ps1 -Target <hmi-ip>
```

The script does ICMP ping, a TCP connect scan of a small fixed port list, and (only with
`-ReadModbus`) one read of holding registers with Modbus function 3. It never writes to
any device and never enables the servo. Stop if the drive shows an alarm.

## Fields to bring back (fills the manifests and the spec)

1. MP2600iec IP and firmware; whether MotionWorks IEC is available.
2. Weintek model, IP, protocol and holding-register base.
3. CGM nameplate: rated torque, rated/peak speed, encoder type/resolution, brake y/n.
4. SGDV display state digit.
5. USB-4750 DI/DO map (I-1..I-15 and outputs) to buttons/switches/lamps.
6. Motor shaft free or coupled (decides if a jog is safe).

## Generic model of the parts without a manifest kind

Placeholders until session I6 reads the nameplates and the drive display. No vendor data
copied; Pn parameters are referred to by function, not reproduced.

### SGDV-1R6AE1A servopack (drive)

| Property | Placeholder | Confirm in I6 |
|---|---|---|
| Rated output current | ~1.6 A | from the display code |
| Power class | ~200 W | — |
| Supply | 3-phase 200 V | — |
| Command interface | analog +/-10 V, pulse+direction (CN1) | which mode the controller uses |
| Field bus | none on this variant | — |
| Encoder feedback | CN1; aux encoder CN13 (5 V) | type/resolution |
| Safe state | advisory ~10 ms; P-OT/N-OT and E-STOP are the authority | — |

### CGM servomotor

| Property | Placeholder | Confirm in I6 |
|---|---|---|
| Rated power | 200 W | nameplate |
| Rated torque | 0.64 N·m | nameplate |
| Rated / max speed | 3000 / 6000 rpm | nameplate |
| Encoder | unknown | type and bits |
| Holding brake | unknown | yes/no |
| Shaft | unknown | free or coupled (gates any jog) |

### Weintek HMI

| Property | Placeholder | Confirm in I5 |
|---|---|---|
| Tool | EasyBuilder Pro (not in this repo) | — |
| Link to controller | Modbus TCP, port 502, holding registers | protocol and register base |
| Ports | HMI Ethernet (RJ45), HMI RS232/485 (DB9) | — |
| Model | Weintek, MT80xx class | exact model |

## How Neuron targets the cell

- Controller program: `neuron emit st --profile yaskawa` produces `GlobalVars.st`, one
  program per module, and `NeuronLib.st`, imported into a MotionWorks IEC project.
- HMI: export a Modbus holding-register tag list (Y-R4) for EasyBuilder Pro.
- Simulation: a `cell` file places the four devices with placeholder timing and runs in
  the twin without any device connected.

## Status

Software model and read-only procedure: done in the repo. Everything that touches the
powered cell (IP/firmware read, HMI map, motor nameplate, I/O map, a decoupled jog) is a
session I5/I6 step, pending until the human runs it.

# Requirements: PLC programs for MotionWorks IEC (Ladder, GRAFCET, ST)

Status: v0.1, phased (2026-12-09). Owner: Martin, with Hell for the translation side.
Context: the Yaskawa MP2600iec of the training cell is programmed in MotionWorks IEC with
Ladder (LD), GRAFCET (SFC) and Structured Text (ST). Neuron already has `rung` (ladder),
`sequence` (GRAFCET) and `neuron emit st|plcopen --profile yaskawa`; the web has no visual
Ladder/GRAFCET and no emit wrapper. The `yaskawa` profile is not yet tried on the vendor
tool (hardware session I5): nothing here claims MotionWorks compatibility until then.

| Id | Requirement | Phase |
|---|---|---|
| MW-R1 | The web and the desktop app can generate the program of a PLC device as ST (`yaskawa` and `generic` profiles) and as PLCopen XML (LD for rungs, SFC for a sequence), with the fidelity report, and keep the result in the device's folder (`<id>/<id>.st`, `<id>/<id>.plcopen.xml`) | 2 |
| MW-R2 | A Ladder view of the `rung` blocks (contacts, coils, series and parallel) that shows the live state of every contact and coil during a run | 3 |
| MW-R3 | A GRAFCET view of `sequence` blocks (steps, transitions with their conditions, the active step) with the live active step during a run | 3 |
| MW-R4 | The three views edit the same program: a change in one is written back as Neuron source (property VIEW-1 of the language spec) | 4 |
| MW-R5 | Import of ST and PLCopen (`neuron import`) from the project explorer | 2 |
| MW-R6 | Checked on the real tool in session I5 before it is documented as MotionWorks-ready | hardware |

Phase 1 (this change, `lab-bench` B-R11): the PLC has all its panel inputs and outputs as
program ports, and the PLC code editor works in the IDE. Phases 2 to 4 are open.

# Requirements: IDE shell and microcontroller workbench (Phase G2–G5, first workbench)

Status: DRAFT v0.1 (2026-11-28). Owner: Martin. Reviewer: Hell. Roadmap rows G2 (shell),
G3 (editor), G4 (chip/pin view), G5 (inspectors). Design: Martin in Figma; the agent
builds temporary layouts in code that Martin refines in Figma, then the code follows the
Figma design.

## Goal

People who already know the usual microcontroller tools (Arduino IDE, MPLAB X,
STM32CubeIDE/CubeMX, TI Code Composer Studio/SysConfig, ESP-IDF) recognise the workflow at
once: pick a board, assign pins, write code, build, flash or simulate, watch the serial
monitor, debug. We follow the **workflow and the panel layout**, never the vendor's
screens, icons, names or manuals (intellectual property). Vendor names appear only
descriptively ("for ESP32 boards").

## Boards, in order

| Board | Chip | In `targets/` today | Simulation today |
|---|---|---|---|
| Arduino UNO R3 / Nano / Mega | ATmega328P / ATmega2560 | yes | yes (Hell's AVR simulator, cycle level) |
| ESP32-S3 DevKit / XIAO | ESP32-S3 | yes | no (Xtensa; interpreter-level only) |
| LP-MSPM0C1104 | MSPM0C1104 (Cortex-M0+) | **no** | no (the ARMv6-M core of Hell's Thumb simulator fits; peripherals missing) |
| PIC (model to confirm) | to confirm | **no** | no |

New chip and board descriptions belong in `targets/` (Hell's area); they are listed as
work for the combine phase. The workbench reads whatever `targets/` contains, so new
boards appear without UI changes.

## Requirements

| Id | Requirement | Acceptance |
|---|---|---|
| W-R1 | IDE shell: activity bar (workbenches), side panel, editor area, bottom panel (output, problems, serial), status bar (board, port, simulated/real). Keyboard reachable, visible focus | every region reachable with Tab; layout survives a reload |
| W-R2 | Board picker ("board manager"): every board of `targets/` with chip, voltage, clock, flash, RAM, trust and simulation level | lists all boards; choosing one updates the status bar and the pin view |
| W-R3 | Pin view ("pin configurator"): the board's header pins and the chip pins they map to, each with its functions (GPIO, PWM, ADC, UART, SPI, I2C, interrupts); assign a function or a name to a pin; conflicts shown | UNO D13 shows PB5 with `gpio`, `spi.sck` and the LED; assigning two functions to one pin is flagged |
| W-R3 v2 | (2026-12-04, Martin) Clicking only selects a pin. The inspector offers uses in plain words (digital output, digital input, input with pull-up, analog input, PWM output, or a bus signal) and a name; the program is the source of truth: a use writes or updates the `io` line (and the safe-state line of an output, `NE0802`), "stop using" removes them. Bus signals are reserved in `src/<device>.pins.json`. Uses show on the diagram as a letter, conflicts name the other pin. FPGA pins show the HDL ports bound with `@ pin(...)`. Find and filter pins | D9 → PWM output → `io motor: pwm(freq: 1 kHz) @ D9` plus `motor.duty = 0 %`, and `neuron check` passes; property tests in `pinRoles.test.ts` |
| W-R4 | Interactive 3D board: generic procedural model built from the board data (PCB, headers, chip, LED, button); hover shows a pin's name and function; clicking a button drives its input; LEDs follow output signals | the blink program lights the 3D LED with the same timing as `neuron run` |
| W-R4 v2 | (2026-12-04, Martin) Replaces W-R4. The files window (IDE) has only the code and the pinout (plus the I/O monitor of a PLC file); 3D models live in the lab bench (`lab-bench` B-R3), where boards are wired and run | the IDE shows no 3D tab for any board |
| W-R5 | Code editor (Monaco) with diagnostics, formatting and hover from the compiler WASM (E1, Hell's finished API, used read-only) | an error shows the same `NE####` as `neuron check` |
| W-R6 | Build / Run / Stop: build through the compiler WASM; Run executes in the engine (interpreter now, Hell's MCU simulators after F7) | Run blinks the LED in the 3D board and the twin |
| W-R6 v2 | (2026-12-04, Martin) Run stays on the open tab: the output summary, the serial monitor and the status bar clock show the run; the lab bench shows it in 3D | Run on the blink program lists the LED changes in Output and counts to 10 s |
| W-R7 | Serial monitor and output console | the UART output of a program appears in the monitor |
| W-R8 | Debugger panels (registers, memory, breakpoints, step, source line highlighted) | after F7 with Hell; placeholders until then |
| W-R9 | UI strings through `next-intl`, English default, Spanish secondary | no hard-coded strings outside `messages/en.json` |
| W-R10 | Desktop (Qt) and web share one UI code base | see design decision D-1 |

| W-R11 | (2026-12-04, Martin) The activity rail always acts: in a project, Files shows the file tree and Devices the devices; without a project, Files shows the scratch program and Devices the board list. Every project file opens in the editor: Neuron files with checks, other files (the manifest, the lab JSON) as plain text, and the files the lab generates (system.*.json, *.pins.json) read only with a visible note. A panel never repeats its title | in a lab-created project every file of the tree shows its text; Files and Devices change the panel with and without a project |
## Out of scope for this spec

PLC, FPGA and robot workbenches (later specs); Android (G8, remote control only, as in
the roadmap); real flashing (desktop and Edge Daemon, G7).

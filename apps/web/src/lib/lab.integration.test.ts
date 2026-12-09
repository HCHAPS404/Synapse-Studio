// End to end with the real compiler WASM (built by `pnpm build:engine`; skipped when it
// is missing): a push button wired to an UNO input toggles the UNO's LED output.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SENSORS } from "@/lib/bench";
import { plcBenchSource } from "@/lib/plcBench";
import type { Project } from "@/lib/projects";
import { press, scenarios, type PartsFile } from "@/lib/parts";
import { simulateSystem, valueAt, type Runner } from "@/lib/systemSim";

const wasm = path.resolve(__dirname, "../../public/compiler/neuron_wasm_bg.wasm");
const glue = path.resolve(__dirname, "../compiler/pkg/neuron_wasm.js");

describe.skipIf(!existsSync(wasm) || !existsSync(glue))("lab with the real compiler", () => {
  it("each press of the button toggles the LED", async () => {
    const neuron = await import(/* @vite-ignore */ glue);
    await neuron.default({ module_or_path: readFileSync(wasm) });
    const run: Runner = async (files, endNs, scenario) => {
      const r = JSON.parse(neuron.run(JSON.stringify(files), endNs, scenario || undefined));
      return r.ok ? { ok: true, events: r.events } : { ok: false, message: r.error.message };
    };
    const project: Project = {
      id: "p",
      name: "lab",
      created: 0,
      updated: 0,
      devices: [{ id: "uno", kind: "mcu", type: "arduino_uno_r3" }],
      folders: [],
      files: {
        "uno/uno.neuron": [
          "module uno for mcu on arduino_uno_r3",
          "io led: gpio.output @ D13",
          "io button: gpio.input @ D2",
          "on interrupt button.rising (prio 2):",
          "  led.toggle()",
          "",
          "safety:",
          "  safe_state:",
          "    led.write(false)",
          "",
        ].join("\n"),
      },
    };
    const parts: PartsFile = {
      version: 1,
      parts: [
        { id: "button", kind: "button", x: 0, y: 0 },
        { id: "led", kind: "led", x: 0, y: 0 },
      ],
      wires: [
        { from: { node: "button", port: "out" }, to: { node: "uno", port: "button" } },
        { from: { node: "uno", port: "led" }, to: { node: "led", port: "in" } },
      ],
    };
    const actions = [...press("button", 1e9), ...press("button", 2e9)];
    const r = await simulateSystem(project, 3e9, run, scenarios(parts, actions));
    expect(r.errors).toEqual([]);
    expect(valueAt(r.events.uno, "led", 0.5e9)).not.toBe("true");
    expect(valueAt(r.events.uno, "led", 1.5e9)).toBe("true");
    expect(valueAt(r.events.uno, "led", 2.5e9)).toBe("false");
  });

  // Bench sensors (lab-bench B-R6, B-R7): the environment the user sets reaches the
  // program as the ADC code, and the program's output follows it.
  it("a temperature sensor above 30 °C switches the fan on", async () => {
    const neuron = await import(/* @vite-ignore */ glue);
    await neuron.default({ module_or_path: readFileSync(wasm) });
    const run: Runner = async (files, endNs, scenario) => {
      const r = JSON.parse(neuron.run(JSON.stringify(files), endNs, scenario || undefined));
      return r.ok ? { ok: true, events: r.events } : { ok: false, message: r.error.message };
    };
    const project: Project = {
      id: "p",
      name: "bench",
      created: 0,
      updated: 0,
      devices: [{ id: "uno", kind: "mcu", type: "arduino_uno_r3" }],
      folders: [],
      files: {
        "uno/uno.neuron": [
          "module uno for mcu on arduino_uno_r3",
          "io temp: adc(resolution: 10) @ A0",
          "io fan: gpio.output @ D7",
          "task control every 100 ms (prio 1):",
          `  fan.write(temp.read() > ${SENSORS.temp.toCode(30)})`,
          "",
          "safety:",
          "  safe_state:",
          "    fan.write(false)",
          "",
        ].join("\n"),
      },
    };
    const parts: PartsFile = {
      version: 1,
      parts: [
        { id: "temp", kind: "temp", x: 0, y: 0 },
        { id: "fan", kind: "motor", x: 0, y: 0 },
      ],
      wires: [
        { from: { node: "temp", port: "out" }, to: { node: "uno", port: "temp" } },
        { from: { node: "uno", port: "fan" }, to: { node: "fan", port: "in" } },
      ],
    };
    const actions = [
      { t_ns: 0, part: "temp", value: String(SENSORS.temp.toCode(25)) },
      { t_ns: 1e9, part: "temp", value: String(SENSORS.temp.toCode(40)) },
    ];
    const r = await simulateSystem(project, 2e9, run, scenarios(parts, actions));
    expect(r.errors).toEqual([]);
    expect(valueAt(r.events.uno, "fan", 0.5e9)).not.toBe("true");
    expect(valueAt(r.events.uno, "fan", 1.5e9)).toBe("true");
  });
  // The PLC bench (lab-bench B-R11): every panel port is in the starter program.
  it("the PLC bench program: switches light their lamps, ON and OFF latch the servo enable", async () => {
    const neuron = await import(/* @vite-ignore */ glue);
    await neuron.default({ module_or_path: readFileSync(wasm) });
    const files = JSON.stringify({ "plc/plc.neuron": plcBenchSource("plc") });
    const at = (ms: number, port: string, v: boolean) => `at ${ms * 1e6} ns: ${port} = ${v}`;
    const scenario = [at(100, "i1", true), at(200, "i1", false), at(300, "btn_on", true), at(350, "btn_on", false), at(500, "btn_off", true), at(550, "btn_off", false)].join("\n");
    const r = JSON.parse(neuron.run(files, 1e9, scenario)) as { ok: boolean; diagnostics: unknown[]; events: { t_ns: number; kind: string; name: string; value: string }[] };
    expect(r.ok).toBe(true);
    expect(r.diagnostics).toEqual([]);
    const lamp = (name: string, ms: number) => valueAt(r.events, name, ms * 1e6);
    expect(lamp("o1", 150)).toBe("true");
    expect(lamp("o1", 250)).not.toBe("true");
    expect(lamp("o11", 320)).toBe("true");
    expect(lamp("o11", 450)).toBe("true");
    expect(lamp("o11", 600)).not.toBe("true");
  });
});

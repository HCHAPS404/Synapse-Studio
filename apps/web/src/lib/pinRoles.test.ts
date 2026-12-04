// Pin roles and the io lines the pin configurator writes (W-R3 v2).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ioType, nameProblem, parseHdlPins, parseIo, removeIo, rolesFor, setIo, suggestName } from "./pinRoles";

// The IDE's starting program (blinkTemplate), with its safety block.
const BLINK = `## Blink the on-board LED twice a second.
module blink for mcu on arduino_uno_r3
io led: gpio.output @ D13
task blink every 500 ms (prio 1):
  led.toggle()

safety:
  safe_state:
    led.write(false)
`;

const ident = fc.stringMatching(/^[a-z][a-z0-9_]{0,8}$/).filter((n) => n !== "led");
const pin = fc.constantFrom("D2", "D3", "D9", "A0", "A4", "GPIO4", "GP15");
const type = fc.constantFrom("gpio.output", "gpio.input", "gpio.input(pull: up)", "adc(resolution: 10)", "pwm(freq: 1 kHz)");

describe("parseIo", () => {
  it("reads names, types and pins, including chip-pin targets", () => {
    const src = `${BLINK}io sensor: adc(resolution: 12) @ ADC1.in0(PA0)\nio button: gpio.input(pull: up) @ D2  # wired to GND\n`;
    expect(parseIo(src).map((l) => [l.name, l.pin, l.role])).toEqual([
      ["led", "D13", "output"],
      ["sensor", "PA0", "analog"],
      ["button", "D2", "input_pullup"],
    ]);
  });

  it("reads FPGA ports bound to package pins", () => {
    const hdl = "module b for hdl\nclock sys: 100 MHz @ pin(E3)\ncircuit c(led: out bit @ pin(H17), sw: in bit @ pin(J15)) on sys:\n";
    expect(parseHdlPins(hdl)).toEqual([
      { name: "sys", dir: "clock", pin: "E3" },
      { name: "led", dir: "out", pin: "H17" },
      { name: "sw", dir: "in", pin: "J15" },
    ]);
  });
});

describe("setIo / removeIo", () => {
  it("adds a new pin after the last io line, and a safe state for an output", () => {
    const out = setIo(BLINK, "motor", "pwm(freq: 1 kHz)", "D9").split("\n");
    expect(out[3]).toBe("io motor: pwm(freq: 1 kHz) @ D9");
    expect(out).toContain("    motor.duty = 0 %");
    expect(setIo(BLINK, "button", "gpio.input", "D2")).not.toContain("button.write");
  });

  it("creates the safety block when there is none", () => {
    const out = setIo("module m for mcu on arduino_uno_r3\ntask t every 1 ms (prio 1):\n  pass\n", "led", "gpio.output", "D13");
    expect(out).toBe("module m for mcu on arduino_uno_r3\nio led: gpio.output @ D13\ntask t every 1 ms (prio 1):\n  pass\n\nsafety:\n  safe_state:\n    led.write(false)\n");
    expect(removeIo(out, "D13")).toBe("module m for mcu on arduino_uno_r3\ntask t every 1 ms (prio 1):\n  pass\n");
  });

  it("renaming or turning an output into an input updates its safe state", () => {
    const renamed = setIo(BLINK, "lamp", "gpio.output", "D13");
    expect(renamed).toContain("    lamp.write(false)");
    expect(renamed).not.toContain("led.write(false)");
    expect(setIo(BLINK, "led", "gpio.input", "D13")).not.toContain("led.write(false)");
  });

  it("after setIo, the pin has exactly one io line with that name and type", () => {
    fc.assert(
      fc.property(ident, type, pin, (name, t, p) => {
        const lines = parseIo(setIo(BLINK, name, t, p)).filter((l) => l.pin === p);
        expect(lines).toHaveLength(1);
        expect(lines[0]?.name).toBe(name);
        expect(lines[0]?.type).toBe(t);
      }),
    );
  });

  it("setIo keeps every other line of the program", () => {
    fc.assert(
      fc.property(ident, type, pin, (name, t, p) => {
        const out = setIo(BLINK, name, t, p).split("\n");
        for (const l of BLINK.split("\n")) expect(out).toContain(l);
      }),
    );
  });

  it("removeIo after adding a new pin gives the program back", () => {
    fc.assert(
      fc.property(ident, type, pin, (name, t, p) => {
        expect(removeIo(setIo(BLINK, name, t, p), p)).toBe(BLINK);
      }),
    );
  });
});

describe("roles and names", () => {
  it("offers direction and analog/PWM roles from the pin functions", () => {
    expect(rolesFor(["gpio", "adc:4", "i2c.sda"]).map((r) => r.id)).toEqual(["output", "input", "input_pullup", "analog", "bus"]);
    expect(rolesFor(["gpio", "pwm:timer1.a"]).map((r) => r.id)).toContain("pwm");
    expect(ioType("analog", "atmega328p")).toBe("adc(resolution: 10)");
    expect(ioType("analog", "rp2040")).toBe("adc(resolution: 12)");
  });

  it("checks names and suggests free ones", () => {
    expect(nameProblem("left_motor", [])).toBeNull();
    expect(nameProblem("Left", [])).toBe("invalid");
    expect(nameProblem("task", [])).toBe("invalid");
    expect(nameProblem("led", ["led"])).toBe("taken");
    expect(suggestName("output", ["led", "led2"])).toBe("led3");
  });
});

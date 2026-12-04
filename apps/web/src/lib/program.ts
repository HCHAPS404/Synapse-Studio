// Helpers around the user's program in the microcontroller workbench.
import type { TraceEvent } from "@/compiler/client";
import type { Board, BoardPin } from "@/lib/targets";

/** The chip pin of the board's on-board LED: `builtin`, or the first LED it lists. */
export function ledChipPin(board: Board): string | null {
  return board.leds.builtin ?? Object.values(board.leds)[0] ?? null;
}

/** Board label of the LED pin (for example D13 on the UNO), or the chip pin name. */
function ledLabel(board: Board, pins: BoardPin[]): string | null {
  const chipPin = ledChipPin(board);
  if (chipPin) return pins.find((p) => p.chipPin === chipPin)?.label ?? chipPin;
  return pins.find((p) => p.functions.includes("gpio"))?.label ?? null;
}

/** Starting program for a board: blink its LED twice a second (already in the
 * formatter's canonical form, so Format leaves it unchanged). */
export function blinkTemplate(board: Board, pins: BoardPin[]): string {
  const pin = ledLabel(board, pins) ?? "D13";
  return [
    "## Blink the on-board LED twice a second.",
    `module blink for mcu on ${board.name}`,
    `io led: gpio.output @ ${pin}`,
    "task blink every 500 ms (prio 1):",
    "  led.toggle()",
    "",
    "safety:",
    "  safe_state:",
    "    led.write(false)",
    "",
  ].join("\n");
}

/** Starting program for an FPGA board: an 8-bit counter on the board clock. */
export function fpgaTemplate(board: Board, id = "counter"): string {
  return [
    "## An 8-bit counter on the board clock.",
    `module ${id} for hdl`,
    `clock sys: 100 MHz @ pin(${board.clockPin ?? "E3"})`,
    "circuit counter(count: out bit<8>) on sys:",
    "  reg value: bit<8> = 0",
    "  on rising(sys):",
    "    value = value +% 1",
    "  comb:",
    "    count = value",
    "",
  ].join("\n");
}

/** Points the program's `module ... on <board>` line at another board. */
export function retarget(source: string, board: string): string {
  return source.replace(/^(module\s+\w+\s+for\s+mcu\s+on\s+)\w+/m, `$1${board}`);
}

/** Digital outputs declared in the program: io name -> pin label. */
export function outputs(source: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of source.matchAll(/^io\s+(\w+)\s*:\s*gpio\.output\s*@\s*(\w+)/gm)) {
    if (m[1] && m[2]) out.set(m[1], m[2]);
  }
  return out;
}

/**
 * The io that drives the on-board LED, if any. Interim: read from the `io` lines of the
 * source; the compiler's NIR has the binding and will replace this when combined.
 */
export function ledIo(source: string, board: Board, pins: BoardPin[]): string | null {
  const led = ledChipPin(board);
  if (!led) return null;
  for (const [io, label] of outputs(source)) {
    const chipPin = pins.find((p) => p.label === label)?.chipPin ?? label;
    if (chipPin === led) return io;
  }
  return null;
}

/** Recorded run of a program, played back in time (the LED and the output pins). */
export interface Playback {
  events: TraceEvent[];
  ledIo: string | null;
  /** Every digital output of the program: io name -> chip pin. */
  pinOf: Record<string, string>;
  endNs: number;
}

/** Digital outputs of the program mapped to chip pins (board label -> chip pin). */
export function outputPins(source: string, pins: BoardPin[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [io, label] of outputs(source)) out[io] = pins.find((p) => p.label === label)?.chipPin ?? label;
  return out;
}

/** Value of output `io` at time `tNs` (last OUT event at or before it). */
export function outputAt(events: TraceEvent[], io: string, tNs: number): boolean {
  let on = false;
  for (const e of events) {
    if (e.t_ns > tNs) break;
    if (e.kind === "OUT" && e.name === io) on = e.value === "true";
  }
  return on;
}

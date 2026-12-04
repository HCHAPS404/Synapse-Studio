// Board and chip data for the IDE, generated from `targets/` by `pnpm build:targets`.

export interface ChipPin {
  name: string;
  functions: string[];
}

export interface Chip {
  name: string;
  arch: string;
  flashBytes: number | null;
  ramBytes: number | null;
  voltageMv: number | null;
  trust: string | null;
  peripherals: { name: string; kind: string; bits: number | null }[];
  pins: ChipPin[];
  maxHz: number | null;
}

export interface Board {
  name: string;
  /** `mcu` (targets/boards) or `fpga` (targets/fpga). */
  kind: "mcu" | "fpga";
  chip: string;
  /** FPGA boards: the package pin of the system clock. */
  clockPin?: string | null;
  runtime: string | null;
  tier: string | null;
  trust: string | null;
  note: string;
  crystalHz: number | null;
  sysclkHz: number | null;
  voltageMv: number | null;
  pins: Record<string, string> | null;
  leds: Record<string, string>;
  buttons: Record<string, string>;
  programmer: string | null;
}

/** A device manifest of `devices/` (what a cell needs to know about a device). */
export interface DeviceManifest {
  name: string;
  kind: "mcu" | "plc" | "fpga" | "robot" | "host" | string;
  target: string | null;
  dialects: string[];
  note: string;
}

/** A link medium of `devices/media`. */
export interface Medium {
  name: string;
  family: string | null;
  speaks: string[];
  eventDriven: boolean;
  note: string;
}

export interface TargetIndex {
  chips: Chip[];
  boards: Board[];
  devices: DeviceManifest[];
  media: Medium[];
}

/** One header pin of a board: its label, the chip pin and the chip pin's functions. */
export interface BoardPin {
  label: string;
  chipPin: string;
  functions: string[];
}

/**
 * How a board runs in the virtual lab today. `cycle`: the real firmware runs in Hell's
 * cycle-level simulator (ATmega328P, RP2040). `program`: the Neuron program runs in the
 * reference interpreter; the firmware itself is not simulated yet.
 */
export type SimLevel = "cycle" | "program";

const CYCLE_CHIPS = new Set(["atmega328p", "rp2040"]);

export function simLevel(chip: string): SimLevel {
  return CYCLE_CHIPS.has(chip) ? "cycle" : "program";
}

export async function loadTargets(): Promise<TargetIndex> {
  const res = await fetch("/targets/index.json");
  if (!res.ok) throw new Error(`targets: HTTP ${res.status}`);
  return (await res.json()) as TargetIndex;
}

/** Header pins of a board, in the board's order. */
export function boardPins(board: Board, chip: Chip): BoardPin[] {
  const fns = new Map(chip.pins.map((p) => [p.name, p.functions]));
  if (board.pins) {
    return Object.entries(board.pins).map(([label, chipPin]) => ({
      label,
      chipPin,
      functions: fns.get(chipPin) ?? [],
    }));
  }
  return chip.pins.map((p) => ({ label: p.name, chipPin: p.name, functions: p.functions }));
}

/** Functions that only one pin may have (a peripheral signal, not plain GPIO). */
export function isExclusive(fn: string): boolean {
  return fn !== "gpio" && !fn.startsWith("int:") && !fn.startsWith("adc:") && fn !== "pwm:ledc";
}

/**
 * Labels of pins whose assigned function is also assigned to another pin, or that share
 * a chip pin with another assigned pin (a header alias such as SDA and A4 on the UNO).
 */
export function conflicts(
  assigned: Record<string, string>,
  chipPinOf: (label: string) => string | null | undefined = () => null,
): Set<string> {
  const byFn = new Map<string, string[]>();
  const byChip = new Map<string, string[]>();
  for (const [label, fn] of Object.entries(assigned)) {
    if (isExclusive(fn)) byFn.set(fn, [...(byFn.get(fn) ?? []), label]);
    const cp = chipPinOf(label);
    if (cp) byChip.set(cp, [...(byChip.get(cp) ?? []), label]);
  }
  const out = new Set<string>();
  for (const labels of [...byFn.values(), ...byChip.values()]) {
    if (labels.length > 1) labels.forEach((l) => out.add(l));
  }
  return out;
}

/** Names as printed on the boards (vendor names only describe the hardware). */
const BOARD_NAMES: Record<string, string> = {
  arduino_mega_2560: "Arduino Mega 2560",
  arduino_nano: "Arduino Nano",
  arduino_uno_r3: "Arduino Uno R3",
  ek_tm4c123gxl: "EK-TM4C123GXL",
  esp32_s3_devkit: "ESP32-S3 DevKit",
  frdm_kl43z: "FRDM-KL43Z",
  nano_33_ble_sense: "Nano 33 BLE Sense",
  nano_33_iot: "Nano 33 IoT",
  nucleo_f446re: "NUCLEO-F446RE",
  nucleo_n657x0_q: "NUCLEO-N657X0-Q",
  raspberry_pi_pico: "Raspberry Pi Pico",
  raspberry_pi_pico_2w: "Raspberry Pi Pico 2 W",
  raspberry_pi_5: "Raspberry Pi 5",
  uno_q: "UNO Q",
  xiao_esp32s3: "XIAO ESP32S3",
  artix7_35t_board: "Artix-7 35T board",
  ice40up5k_breakout: "iCE40 UP5K breakout",
  nexys_a7_100t: "Nexys A7-100T",
};
const WORDS: Record<string, string> = { pi: "Pi", iot: "IoT", ble: "BLE", plc: "PLC", io: "I/O", scara: "SCARA", hmi: "HMI", iec: "IEC", "6axis": "6-axis", mp2600iec: "MP2600iec" };

/** `arduino_uno_r3` -> `Arduino Uno R3`, for people who do not read identifiers. */
export function friendlyName(name: string): string {
  const known = BOARD_NAMES[name];
  if (known) return known;
  return name
    .split("_")
    .map((w) => WORDS[w] ?? (/\d/.test(w) || w.length <= 2 ? w.toUpperCase() : w[0]?.toUpperCase() + w.slice(1)))
    .join(" ");
}

/** Message key of a pin function, for its plain-language name (`ide.pins.fn.<key>`). */
export function functionKey(fn: string): string {
  if (fn === "gpio") return "gpio";
  if (fn.startsWith("pwm")) return "pwm";
  if (fn.startsWith("adc")) return "adc";
  if (fn.startsWith("int")) return "interrupt";
  if (fn.startsWith("uart")) return "serial";
  if (fn.startsWith("spi")) return "spi";
  if (fn.startsWith("i2c")) return "i2c";
  if (fn === "xtal" || fn === "reset") return "reserved";
  return "other";
}

// What a pin is used for (pin configurator, spec ide-mcu-workbench W-R3 v2): the roles a
// pin can take from its functions, and the `io` lines of the program that use pins. The
// program is the source of truth for digital, analog and PWM pins; bus pins (serial,
// SPI, I²C) have no `io` line and are reserved in `src/<device>.pins.json`.

export type IoRole = "output" | "input" | "input_pullup" | "analog" | "pwm";
export type RoleId = IoRole | "bus";

export interface Role {
  id: RoleId;
  /** The pin function the role uses: `gpio`, `adc:0`, `pwm:timer1.a`, `i2c.sda`… */
  fn: string;
}

const BUS = /^(uart|usart|lpuart|uarte|sercom|spi|i2c)/;

/** Roles a pin can take, most common first. */
export function rolesFor(functions: string[]): Role[] {
  const out: Role[] = [];
  if (functions.includes("gpio")) out.push({ id: "output", fn: "gpio" }, { id: "input", fn: "gpio" }, { id: "input_pullup", fn: "gpio" });
  const adc = functions.find((f) => /^adc:\d+$/.test(f));
  if (adc) out.push({ id: "analog", fn: adc });
  const pwm = functions.find((f) => f.startsWith("pwm"));
  if (pwm) out.push({ id: "pwm", fn: pwm });
  for (const f of functions) if (BUS.test(f)) out.push({ id: "bus", fn: f });
  return out;
}

/** The `io` type of a role on a chip (AVR ADCs have 10 bits, the others 12). */
export function ioType(role: IoRole, chip: string): string {
  switch (role) {
    case "output":
      return "gpio.output";
    case "input":
      return "gpio.input";
    case "input_pullup":
      return "gpio.input(pull: up)";
    case "analog":
      return `adc(resolution: ${chip.startsWith("atmega") ? 10 : 12})`;
    case "pwm":
      return "pwm(freq: 1 kHz)";
  }
}

export function roleOfType(type: string): IoRole | null {
  const t = type.replace(/\s+/g, "");
  if (t === "gpio.output" || t.startsWith("gpio.output(")) return "output";
  if (t.startsWith("gpio.input")) return t.includes("pull:up") ? "input_pullup" : "input";
  if (t.startsWith("adc")) return "analog";
  if (t.startsWith("pwm")) return "pwm";
  return null;
}

export interface IoLine {
  name: string;
  type: string;
  /** The text after `@`, e.g. `D13` or `ADC1.in0(PA0)`. */
  target: string;
  /** The board pin label it uses (`PA0` for `ADC1.in0(PA0)`). */
  pin: string;
  role: IoRole | null;
  /** Line index in the source. */
  line: number;
}

const IO = /^io\s+([A-Za-z_]\w*)\s*:\s*(.+?)\s*@\s*([A-Za-z_][\w.]*(?:\([^)]*\))?)\s*(?:#.*)?$/;

/** The `io` lines of a program, in order. */
export function parseIo(source: string): IoLine[] {
  const out: IoLine[] = [];
  source.split("\n").forEach((text, line) => {
    const m = IO.exec(text.replace(/\r$/, ""));
    if (!m || !m[1] || !m[2] || !m[3]) return;
    const target = m[3];
    const pin = /\(([^)]+)\)$/.exec(target)?.[1] ?? target;
    out.push({ name: m[1], type: m[2], target, pin, role: roleOfType(m[2]), line });
  });
  return out;
}

export function ioText(name: string, type: string, pin: string): string {
  return `io ${name}: ${type} @ ${pin}`;
}

/**
 * The safe-state line an output needs (the compiler requires one, `NE0802`): off for a
 * digital output, 0 % duty for PWM. Inputs need none.
 */
export function safeLine(role: IoRole | null, name: string): string | null {
  if (role === "output") return `${name}.write(false)`;
  if (role === "pwm") return `${name}.duty = 0 %`;
  return null;
}

const indentOf = (l: string) => /^\s*/.exec(l)?.[0].length ?? 0;

/** Index of the `safe_state:` line and of the last line of its body (-1 when absent). */
function safeBlock(lines: string[]): { head: number; last: number } {
  const head = lines.findIndex((l) => /^\s*safe_state:\s*$/.test(l));
  if (head < 0) return { head: -1, last: -1 };
  let last = head;
  for (let i = head + 1; i < lines.length; i++) {
    const l = lines[i] ?? "";
    if (l.trim() === "") continue;
    if (indentOf(l) <= indentOf(lines[head] ?? "")) break;
    last = i;
  }
  return { head, last };
}

/** Adds the safe-state line of an output, creating `safety:` / `safe_state:` if needed. */
function ensureSafe(source: string, name: string, role: IoRole | null): string {
  const text = safeLine(role, name);
  if (!text) return source;
  const lines = source.split("\n");
  const { head, last } = safeBlock(lines);
  if (head >= 0) {
    const body = lines.slice(head + 1, last + 1);
    if (body.some((l) => l.trim().startsWith(`${name}.`))) return source;
    lines.splice(last + 1, 0, `${" ".repeat(indentOf(lines[head] ?? "") + 2)}${text}`);
    return lines.join("\n");
  }
  const end = lines.at(-1) === "" ? lines.length - 1 : lines.length;
  const block = ["safety:", "  safe_state:", `    ${text}`];
  lines.splice(end, 0, ...(end > 0 && lines[end - 1]?.trim() !== "" ? ["", ...block] : block));
  return lines.join("\n");
}

/** Removes the safe-state line written for `name`, and the block when it becomes empty. */
function dropSafe(source: string, name: string): string {
  const lines = source.split("\n");
  const { head, last } = safeBlock(lines);
  if (head < 0) return source;
  const auto = new Set([`${name}.write(false)`, `${name}.duty = 0 %`]);
  const at = lines.findIndex((l, i) => i > head && i <= last && auto.has(l.trim()));
  if (at < 0) return source;
  lines.splice(at, 1);
  const after = safeBlock(lines);
  if (after.last === after.head) {
    // An empty safe_state (and an empty safety block) would not parse.
    lines.splice(after.head, 1);
    const safety = after.head - 1;
    const next = lines.slice(safety + 1).find((l) => l.trim() !== "");
    if (/^\s*safety:\s*$/.test(lines[safety] ?? "") && (next === undefined || indentOf(next) <= indentOf(lines[safety] ?? ""))) {
      lines.splice(safety, 1);
      if (lines[safety - 1]?.trim() === "" && (lines[safety] === undefined || lines[safety] === "")) lines.splice(safety - 1, 1);
    }
  }
  return lines.join("\n");
}

/**
 * Puts `io name: type @ pin` in the program: it replaces the line that already uses the
 * pin (or, failing that, the name), or goes after the last `io` line, or after the
 * `module` line. Outputs also get their safe-state line.
 */
export function setIo(source: string, name: string, type: string, pin: string): string {
  const lines = source.split("\n");
  const ios = parseIo(source);
  const text = ioText(name, type, pin);
  const same = ios.find((l) => l.pin === pin) ?? ios.find((l) => l.name === name);
  let out: string;
  if (same) {
    lines[same.line] = text;
    // A second line on the same pin would be a conflict the user did not ask for.
    const extra = ios.filter((x) => x !== same && x.pin === pin);
    for (const l of [...extra].reverse()) lines.splice(l.line, 1);
    out = lines.join("\n");
    for (const old of [same, ...extra]) if (old.name !== name || old.role !== roleOfType(type)) out = dropSafe(out, old.name);
  } else {
    const last = ios.at(-1);
    const moduleLine = lines.findIndex((l) => /^module\s/.test(l));
    const at = last ? last.line + 1 : moduleLine >= 0 ? moduleLine + 1 : 0;
    lines.splice(at, 0, text);
    out = lines.join("\n");
  }
  return ensureSafe(out, name, roleOfType(type));
}

/** Removes every `io` line that uses `pin`. */
export interface HdlPort {
  name: string;
  dir: "in" | "out" | "inout" | "clock";
  /** FPGA package pin, e.g. `H17`. */
  pin: string;
}

/** Ports of an HDL module bound to package pins: `clock sys: … @ pin(E3)`, `led: out bit @ pin(H17)`. */
export function parseHdlPins(source: string): HdlPort[] {
  const out: HdlPort[] = [];
  for (const m of source.matchAll(/^\s*clock\s+([A-Za-z_]\w*)\s*:[^@\n]*@\s*pin\((\w+)\)/gm)) {
    if (m[1] && m[2]) out.push({ name: m[1], dir: "clock", pin: m[2] });
  }
  for (const m of source.matchAll(/([A-Za-z_]\w*)\s*:\s*(inout|in|out)\b[^@,)\n]*@\s*pin\((\w+)\)/g)) {
    if (m[1] && m[2] && m[3]) out.push({ name: m[1], dir: m[2] as HdlPort["dir"], pin: m[3] });
  }
  return out;
}

/** Removes every `io` line that uses `pin`, with the safe-state lines written for them. */
export function removeIo(source: string, pin: string): string {
  const gone = parseIo(source).filter((l) => l.pin === pin);
  if (gone.length === 0) return source;
  const drop = new Set(gone.map((l) => l.line));
  let out = source
    .split("\n")
    .filter((_, i) => !drop.has(i))
    .join("\n");
  for (const l of gone) out = dropSafe(out, l.name);
  return out;
}

const KEYWORDS = new Set(
  "module for on io task every prio safety safe_state signal var let const fn if else match while loop return true false and or not fsm state sequence wait on fault verify test use pub mut".split(
    " ",
  ),
);

/** Why a name cannot be an io name, or null when it can. */
export function nameProblem(name: string, taken: Iterable<string>): "invalid" | "taken" | null {
  if (!/^[a-z_][a-z0-9_]*$/.test(name) || KEYWORDS.has(name)) return "invalid";
  for (const t of taken) if (t === name) return "taken";
  return null;
}

const BASE: Record<IoRole, string> = { output: "led", input: "button", input_pullup: "button", analog: "sensor", pwm: "motor" };

/** A free name for a role: `led`, then `led2`, `led3`… */
export function suggestName(role: IoRole, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base = BASE[role];
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(`${base}${i}`)) return `${base}${i}`;
}

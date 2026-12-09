// The starter program of the servo training bench PLC (lab-bench B-R11): every switch,
// push button and lamp of its panel is a port, on the address of its place in the model
// (`portNodes`: byte * 8 + bit indexes the switches I1..I15, then ON and OFF).

/** Number of toggle switches and pilot lamps of the bench panel (from its `bench.json`). */
export const BENCH_SWITCHES = 15;
export const BENCH_LAMPS = 11;

const addr = (prefix: "I" | "Q", index: number) => `%${prefix}${Math.floor(index / 8)}.${index % 8}`;

/** Names and addresses of every input and output port of the starter program. */
export function plcBenchPorts(): { inputs: [string, string][]; outputs: [string, string][] } {
  const inputs: [string, string][] = Array.from({ length: BENCH_SWITCHES }, (_, i) => [`i${i + 1}`, addr("I", i)]);
  inputs.push(["btn_on", addr("I", BENCH_SWITCHES)], ["btn_off", addr("I", BENCH_SWITCHES + 1)]);
  const outputs: [string, string][] = Array.from({ length: BENCH_LAMPS }, (_, i) => [`o${i + 1}`, addr("Q", i)]);
  return { inputs, outputs };
}

/**
 * Switch `iN` lights lamp `oN` (N = 1..10), so each switch and lamp can be tried at once.
 * ON and OFF latch lamp 11 (the servo enable), and switches 11 to 15 are free for tests.
 */
export function plcBenchSource(id: string): string {
  const { inputs, outputs } = plcBenchPorts();
  const mirror = Array.from({ length: BENCH_LAMPS - 1 }, (_, i) => [`rung mirror_${i + 1}:`, `  o${i + 1} = i${i + 1}`, ""]).flat();
  return [
    "## Servo training bench: every switch, push button and lamp of the panel is a port.",
    "## Switch iN lights lamp oN (1 to 10). ON and OFF latch lamp 11, the servo enable.",
    `module ${id} for plc`,
    "scan 10 ms",
    "inputs:",
    ...inputs.map(([n, a]) => `  ${n}: bool @ ${a}`),
    "",
    "outputs:",
    ...outputs.map(([n, a]) => `  ${n}: bool @ ${a}`),
    "",
    ...mirror,
    "rung servo_enable:",
    "  o11 = (btn_on or o11) and not btn_off",
    "",
    "safety:",
    "  safe_state:",
    ...outputs.map(([n]) => `    ${n} = false`),
    "",
  ].join("\n");
}

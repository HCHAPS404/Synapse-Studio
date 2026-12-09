// Typed wrapper over the Neuron compiler in WebAssembly (Hell's E1 API, used as is;
// shapes documented in packages/wasm-glue/README.md). The JS glue in ./pkg is generated
// by `pnpm build:engine`.
import init, * as neuron from "./pkg/neuron_wasm";
import { compilerFiles } from "@/lib/layout";

export interface Pos {
  line: number;
  col: number;
}

export interface Diagnostic {
  code: string;
  severity: "error" | "warning" | "note" | string;
  message: string;
  help: string | null;
  file: string;
  span: [number, number];
  start: Pos;
  end: Pos;
  rendered: string;
}

export interface CheckReply {
  has_errors: boolean;
  diagnostics: Diagnostic[];
}

export interface TraceEvent {
  t_ns: number;
  kind: string;
  name: string;
  value: string;
}

export interface RunReply {
  end_ns: number;
  now_ns: number;
  fault: string | null;
  trace: string;
  events: TraceEvent[];
  diagnostics: Diagnostic[];
}

export interface HoverReply {
  hover: { markdown: string; start: number; end: number } | null;
}

interface Failure {
  ok: false;
  error: { kind: string; message: string };
  diagnostics?: Diagnostic[];
}

export type Reply<T> = ({ ok: true } & T) | Failure;

let ready: Promise<unknown> | null = null;

/** Loads the compiler module once. */
export function loadCompiler(): Promise<unknown> {
  ready ??= init({ module_or_path: "/compiler/neuron_wasm_bg.wasm" });
  return ready;
}

const files = (name: string, text: string) => JSON.stringify({ [name]: text });

export async function check(name: string, text: string): Promise<Reply<CheckReply>> {
  await loadCompiler();
  return JSON.parse(neuron.check(files(name, text))) as Reply<CheckReply>;
}

/** Checks a whole package (`{path: text}`, may include `neuron.toml`). */
export async function checkFiles(all: Record<string, string>): Promise<Reply<CheckReply>> {
  await loadCompiler();
  return JSON.parse(neuron.check(JSON.stringify(compilerFiles(all)))) as Reply<CheckReply>;
}

export async function format(text: string): Promise<Reply<{ text: string; changed: boolean }>> {
  await loadCompiler();
  return JSON.parse(neuron.format(text)) as Reply<{ text: string; changed: boolean }>;
}

/** `byteOffset` is a UTF-8 byte offset into `text`. */
export async function hover(name: string, text: string, byteOffset: number): Promise<Reply<HoverReply>> {
  await loadCompiler();
  return JSON.parse(neuron.hover(files(name, text), name, byteOffset)) as Reply<HoverReply>;
}

export async function run(name: string, text: string, endNs: number): Promise<Reply<RunReply>> {
  return runFiles({ [name]: text }, endNs, "");
}

let worker: Worker | null = null;
let nextJob = 0;
const waiting = new Map<number, { resolve: (reply: string) => void; job: [string, number, string | undefined] }>();
let workerBroken = false;

/** Same as the worker, on this thread (fallback when the worker cannot start). */
async function runHere(files: string, endNs: number, scenario: string | undefined): Promise<string> {
  await loadCompiler();
  return neuron.run(files, endNs, scenario);
}

function runWorker(): Worker | null {
  if (workerBroken || typeof window === "undefined" || typeof Worker === "undefined") return null;
  if (!worker) {
    try {
      worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<{ id: number; reply: string }>) => {
        waiting.get(e.data.id)?.resolve(e.data.reply);
        waiting.delete(e.data.id);
      };
      // A worker that fails to load: finish its jobs here and stop using it.
      worker.onerror = () => {
        workerBroken = true;
        worker?.terminate();
        worker = null;
        for (const [id, w] of waiting) {
          waiting.delete(id);
          void runHere(...w.job).then(w.resolve);
        }
      };
    } catch {
      return null;
    }
  }
  return worker;
}

/**
 * Runs a whole package with an optional scenario (`at 100 ms: start = true` lines), in
 * the Web Worker when the browser has one, otherwise on this thread.
 */
export async function runFiles(all: Record<string, string>, endNs: number, scenario: string): Promise<Reply<RunReply>> {
  const w = runWorker();
  if (w) {
    const id = nextJob++;
    const job: [string, number, string | undefined] = [JSON.stringify(compilerFiles(all)), endNs, scenario || undefined];
    const reply = await new Promise<string>((resolve) => {
      waiting.set(id, { resolve, job });
      w.postMessage({ id, files: job[0], endNs, scenario: job[2] });
    });
    return JSON.parse(reply) as Reply<RunReply>;
  }
  await loadCompiler();
  return JSON.parse(neuron.run(JSON.stringify(compilerFiles(all)), endNs, scenario || undefined)) as Reply<RunReply>;
}

/** UTF-8 byte offset of a UTF-16 string index. */
export function byteOffset(text: string, index: number): number {
  return new TextEncoder().encode(text.slice(0, index)).length;
}

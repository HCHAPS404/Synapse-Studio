// The assistant page (spec web-assistant): the `POST /v1/ai/propose` contract of Hell's
// Core API (`ai-assistant/design.md`), whether the deployed API has it, the request with
// the session, the error messages, the local history and the line diff of a proposal.
// The reply is untrusted JSON: every field is checked. These types are written from the
// design doc until H2.4 generates them in `sdk-ts` from the OpenAPI.
import { useSyncExternalStore } from "react";
import { CORE, currentSession, guest } from "@/lib/auth";
import { CELL, deviceFile } from "@/lib/layout";
import type { DeviceKind, Project } from "@/lib/projects";

export const PROPOSE_PATH = "/v1/ai/propose";
const TIMEOUT_MS = 120_000;

export type Mode = "classic" | "assistant" | "byo";
export type Dialect = "mcu" | "plc" | "hdl" | "robot" | "host" | "cell";

export interface Diagnostic {
  code: string;
  message: string;
  line: number | null;
}

export interface Proposal {
  program: string;
  verified: boolean;
  attempts: number;
  explanation: string;
  diagnostics: Diagnostic[];
  model: string | null;
  usage: { input: number; output: number } | null;
}

export type ProposeError = "not_connected" | "failed" | "quota" | "unreachable" | "invalid" | "auth";

export type ProposeResult = { ok: true; proposal: Proposal } | { ok: false; error: ProposeError; message?: string };

/** Your own model: an OpenAI-compatible endpoint, its model and a key (kept in memory only). */
export interface OwnModel {
  baseUrl: string;
  model: string;
  key: string;
}

export interface ProposeRequest {
  goal: string;
  dialect: Dialect;
  source?: string;
  board?: string;
  mode: Exclude<Mode, "classic">;
  own?: OwnModel;
}

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** A propose reply, or `null` when it is not one (missing program or verdict). */
export function parseProposal(json: unknown): Proposal | null {
  const j = rec(json);
  if (typeof j.program !== "string" || typeof j.verified !== "boolean") return null;
  const diagnostics = (Array.isArray(j.diagnostics) ? j.diagnostics : []).map((d): Diagnostic => {
    const x = rec(d);
    const line = num(x.line, num(rec(x.start).line, -1));
    return { code: str(x.code, "NE0000"), message: str(x.message), line: line >= 0 ? line : null };
  });
  const u = rec(j.usage);
  return {
    program: j.program,
    verified: j.verified,
    attempts: Math.max(1, Math.round(num(j.attempts, 1))),
    explanation: str(j.explanation),
    diagnostics,
    model: typeof j.model === "string" ? j.model : null,
    usage: "input_tokens" in u || "output_tokens" in u ? { input: num(u.input_tokens), output: num(u.output_tokens) } : null,
  };
}

/** Maps a failed call (`{"code": "NE13xx", ...}`) to what the page says. */
export function proposeError(status: number, code: unknown): ProposeError {
  if (code === "NE1301" || status === 404 || status === 405) return "not_connected";
  if (code === "NE1104" || code === "NE1103" || status === 429) return "quota";
  if (status === 401 || status === 403) return "auth";
  if (code === "NE1302" || status >= 500) return "failed";
  return "invalid";
}

let status: Promise<"ready" | "missing" | "unknown"> | null = null;

/** Whether the deployed Core API has the propose endpoint (its OpenAPI lists it). */
export function assistantStatus(): Promise<"ready" | "missing" | "unknown"> {
  status ??= (async () => {
    try {
      const r = await fetch(`${CORE}/openapi.json`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      if (!r.ok) return r.status === 404 ? "missing" : "unknown";
      return "post" in rec(rec(rec(await r.json()).paths)[PROPOSE_PATH]) ? "ready" : "missing";
    } catch {
      return "unknown";
    }
  })();
  return status;
}

/** The request body; the key of your own model goes in it for this call only. */
export function proposeBody(req: ProposeRequest): Record<string, unknown> {
  const body: Record<string, unknown> = { goal: req.goal, dialect: req.dialect, mode: req.mode === "byo" ? "bring-your-own" : "assistant" };
  if (req.source) body.source = req.source;
  if (req.board) body.board = req.board;
  if (req.mode === "byo" && req.own) {
    body.byo_key = req.own.key;
    if (req.own.baseUrl) body.byo_base_url = req.own.baseUrl;
    if (req.own.model) body.byo_model = req.own.model;
  }
  return body;
}

/** Sends a request with the signed-in session, or a guest session made for it. */
export async function propose(req: ProposeRequest): Promise<ProposeResult> {
  let token = currentSession()?.token ?? null;
  if (!token) {
    const g = await guest();
    if (!g.ok) return { ok: false, error: g.error === "unreachable" ? "unreachable" : "auth" };
    token = g.session.token;
  }
  try {
    const r = await fetch(`${CORE}${PROPOSE_PATH}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(proposeBody(req)),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let json: unknown = null;
    try {
      json = await r.json();
    } catch {
      json = null;
    }
    if (!r.ok) {
      const j = rec(json);
      return { ok: false, error: proposeError(r.status, j.code), message: str(j.message) || undefined };
    }
    const proposal = parseProposal(json);
    return proposal ? { ok: true, proposal } : { ok: false, error: "invalid" };
  } catch {
    return { ok: false, error: "unreachable" };
  }
}

// ---------------------------------------------------------------- context

export interface Target {
  /** The file the request is about. */
  file: string;
  dialect: Dialect;
  board?: string;
  label: string;
}

const DIALECT: Record<DeviceKind, Dialect> = { mcu: "mcu", plc: "plc", fpga: "hdl", robot: "robot", host: "host" };

/** The files of a project the assistant can work on: each device's module and the cell. */
export function targetsOf(p: Project): Target[] {
  const out: Target[] = p.devices.map((d) => ({ file: deviceFile(d.id), dialect: DIALECT[d.kind], board: d.type, label: d.id }));
  if (p.files[CELL] !== undefined) out.push({ file: CELL, dialect: "cell", label: "system" });
  return out.filter((t) => p.files[t.file] !== undefined);
}

// ---------------------------------------------------------------- history

export interface Exchange {
  id: string;
  goal: string;
  /** Epoch ms. */
  at: number;
  file: string | null;
  reply: Proposal | null;
  error: ProposeError | null;
}

export const HISTORY_MAX = 20;
const historyKey = (project: string | null) => `synapse.assistant.${project ?? "scratch"}`;

/** Stored exchanges, newest last, at most `HISTORY_MAX`; bad entries are dropped. */
export function parseHistory(text: string | null): Exchange[] {
  try {
    const list = JSON.parse(text ?? "[]") as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .map((e): Exchange | null => {
        const x = rec(e);
        if (typeof x.id !== "string" || typeof x.goal !== "string" || typeof x.at !== "number") return null;
        return { id: x.id, goal: x.goal, at: x.at, file: typeof x.file === "string" ? x.file : null, reply: x.reply ? parseProposal(x.reply) : null, error: (typeof x.error === "string" ? x.error : null) as ProposeError | null };
      })
      .filter((e): e is Exchange => e !== null)
      .slice(-HISTORY_MAX);
  } catch {
    return [];
  }
}

/** A new exchange for a request sent now (no reply yet). */
export function newExchange(goal: string, file: string | null): Exchange {
  const at = Date.now();
  return { id: `x${at.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, goal, at, file, reply: null, error: null };
}

export function addExchange(list: Exchange[], e: Exchange): Exchange[] {
  return [...list.filter((x) => x.id !== e.id), e].slice(-HISTORY_MAX);
}

// Stored settings and history, read after hydration (the server renders the defaults),
// and shared by every tab: a write fires an event, other tabs get `storage`.
const EVENT = "synapse:assistant";
export const MODE_KEY = "synapse.assistant.mode";
export const OWN_KEY = "synapse.assistant.own";
export const historyKeyOf = historyKey;

function subscribeStored(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The stored text of `key`; `null` on the server and when nothing is stored. */
export function useStored(key: string): string | null {
  return useSyncExternalStore(
    subscribeStored,
    () => readStored(key),
    () => null,
  );
}

export function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage full or blocked: the change lasts for this page only.
  }
  window.dispatchEvent(new Event(EVENT));
}

export const parseMode = (text: string | null): Mode => (text === "assistant" || text === "byo" ? text : "classic");

/** Base URL and model of your own model (not secret); a key is never stored. */
export function parseOwn(text: string | null): Omit<OwnModel, "key"> {
  try {
    const o = rec(JSON.parse(text ?? "{}"));
    return { baseUrl: str(o.baseUrl), model: str(o.model) };
  } catch {
    return { baseUrl: "", model: "" };
  }
}

export function loadHistory(project: string | null): Exchange[] {
  return parseHistory(readStored(historyKey(project)));
}

export function saveHistory(project: string | null, list: Exchange[]): void {
  writeStored(historyKey(project), JSON.stringify(list.slice(-HISTORY_MAX)));
}

// ---------------------------------------------------------------- diff

export interface DiffLine {
  kind: "same" | "add" | "del";
  text: string;
  /** Line number in the new text (`same`, `add`) or the old one (`del`). */
  n: number;
}

/** Line diff of `before` -> `after` (longest common subsequence; files are small). */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before === "" ? [] : before.replace(/\n$/, "").split("\n");
  const b = after === "" ? [] : after.replace(/\n$/, "").split("\n");
  const m = a.length;
  const n = b.length;
  const L: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i]![j] = a[i] === b[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      out.push({ kind: "same", text: b[j]!, n: j + 1 });
      i++;
      j++;
    } else if (j < n && (i >= m || L[i]![j + 1]! >= L[i + 1]![j]!)) {
      out.push({ kind: "add", text: b[j]!, n: j + 1 });
      j++;
    } else {
      out.push({ kind: "del", text: a[i]!, n: i + 1 });
      i++;
    }
  }
  return out;
}

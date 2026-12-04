// Log in / log out against Hell's Core API (spec .kiro/specs/web-auth/). Calls go to the
// same-origin proxy `/core` (next.config rewrites to NEXT_PUBLIC_API_URL). The token is kept
// in sessionStorage, or localStorage with "keep me signed in"; it is never logged or shown.
import { useSyncExternalStore } from "react";

export const CORE = "/core";
const KEY = "synapse.session";
const EVENT = "synapse:session";
const TIMEOUT_MS = 15_000;

export interface Session {
  token: string;
  role: string;
  /** Email of the account, or `null` for a guest session. */
  email: string | null;
  /** ISO time. */
  expiresAt: string;
}

export type AuthError = "credentials" | "rate_limited" | "unreachable" | "invalid" | "server" | "unavailable" | "exists";

export type AuthResult = { ok: true; session: Session } | { ok: false; error: AuthError; message?: string };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function stores(): Store[] {
  if (typeof window === "undefined") return [];
  return [window.sessionStorage, window.localStorage];
}

/** A stored session, or null when there is none or it expired. */
export function parseSession(text: string | null, now: number): Session | null {
  if (!text) return null;
  try {
    const s = JSON.parse(text) as Partial<Session>;
    if (typeof s.token !== "string" || typeof s.role !== "string" || typeof s.expiresAt !== "string") return null;
    const exp = Date.parse(s.expiresAt);
    if (!Number.isFinite(exp) || exp <= now) return null;
    return { token: s.token, role: s.role, email: typeof s.email === "string" ? s.email : null, expiresAt: s.expiresAt };
  } catch {
    return null;
  }
}

let cached: { raw: string | null; session: Session | null } = { raw: null, session: null };

export function currentSession(): Session | null {
  let raw: string | null = null;
  for (const s of stores()) {
    try {
      raw = s.getItem(KEY) ?? raw;
    } catch {
      // Storage blocked: logged out.
    }
  }
  // Same object while nothing changed, as useSyncExternalStore needs.
  if (raw !== cached.raw || (cached.session && Date.parse(cached.session.expiresAt) <= Date.now())) {
    cached = { raw, session: parseSession(raw, Date.now()) };
  }
  return cached.session;
}

function save(session: Session | null, keep: boolean) {
  for (const s of stores()) {
    try {
      s.removeItem(KEY);
    } catch {
      // ignore
    }
  }
  if (session) {
    try {
      (keep ? window.localStorage : window.sessionStorage).setItem(KEY, JSON.stringify(session));
    } catch {
      // Private mode: the session lasts for this page only.
    }
  }
  window.dispatchEvent(new Event(EVENT));
}

export function logout(): void {
  save(null, false);
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  // Another tab logged in or out (localStorage), or the session expired.
  window.addEventListener("storage", onChange);
  const timer = window.setInterval(onChange, 30_000);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
    window.clearInterval(timer);
  };
}

/** The signed-in session, or null. Always null during server rendering. */
export function useSession(): Session | null {
  return useSyncExternalStore(subscribe, currentSession, () => null);
}

/** Maps a Core API failure (`{"code": "NE11xx", ...}`) to a message key. */
export function errorOf(status: number, code: unknown): AuthError {
  if (code === "NE1105" || status === 401) return "credentials";
  if (code === "NE1103" || status === 429) return "rate_limited";
  if (status === 409) return "exists";
  // The deployed API has no such route (an older deployment).
  if (status === 404 || status === 405) return "unavailable";
  if (status >= 500) return "server";
  return "invalid";
}

async function call(path: string, body?: unknown): Promise<{ status: number; json: unknown } | null> {
  try {
    const r = await fetch(`${CORE}${path}`, {
      method: "POST",
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let json: unknown = null;
    try {
      json = await r.json();
    } catch {
      json = null;
    }
    return { status: r.status, json };
  } catch {
    return null;
  }
}

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

export async function login(email: string, password: string, keep: boolean): Promise<AuthResult> {
  const r = await call("/v1/auth/login", { email: email.trim(), password });
  if (!r) return { ok: false, error: "unreachable" };
  const j = rec(r.json);
  if (r.status !== 200) return { ok: false, error: errorOf(r.status, j.code) };
  if (typeof j.access_token !== "string" || typeof j.role !== "string" || typeof j.expires_at !== "string") {
    return { ok: false, error: "invalid" };
  }
  const session: Session = { token: j.access_token, role: j.role, email: email.trim().toLowerCase(), expiresAt: j.expires_at };
  save(session, keep);
  return { ok: true, session };
}

/** A login-free guest session (the judges' path). */
export async function guest(): Promise<AuthResult> {
  const r = await call("/v1/guest");
  if (!r) return { ok: false, error: "unreachable" };
  const j = rec(r.json);
  if (r.status !== 200 && r.status !== 201) return { ok: false, error: errorOf(r.status, j.code) };
  if (typeof j.token !== "string" || typeof j.expires_at !== "string") return { ok: false, error: "invalid" };
  const session: Session = { token: j.token, role: "guest", email: null, expiresAt: j.expires_at };
  save(session, false);
  return { ok: true, session };
}

export const REGISTER_PATH = "/v1/auth/register";

/** Password rules shown on the sign-up form (L-R6). */
export function passwordRules(password: string): { length: boolean; letter: boolean; digit: boolean } {
  return { length: password.length >= 10, letter: /\p{L}/u.test(password), digit: /\d/.test(password) };
}

let signup: Promise<"open" | "closed" | "unknown"> | null = null;

/**
 * Whether the deployed Core API accepts sign-ups: its OpenAPI document lists
 * `POST /v1/auth/register`. "unknown" when the server does not answer.
 */
export function signupStatus(): Promise<"open" | "closed" | "unknown"> {
  signup ??= (async () => {
    try {
      const r = await fetch(`${CORE}/openapi.json`, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!r.ok) return r.status === 404 ? "closed" : "unknown";
      const doc = rec(await r.json());
      const path = rec(rec(doc.paths)[REGISTER_PATH]);
      return "post" in path ? "open" : "closed";
    } catch {
      return "unknown";
    }
  })();
  return signup;
}

/** Creates an account and signs in with it (proposed contract in web-auth L-R6). */
export async function register(email: string, password: string): Promise<AuthResult> {
  const r = await call(REGISTER_PATH, { email: email.trim(), password });
  if (!r) return { ok: false, error: "unreachable" };
  const j = rec(r.json);
  if (r.status !== 200 && r.status !== 201) return { ok: false, error: errorOf(r.status, j.code) };
  if (typeof j.access_token !== "string" || typeof j.role !== "string" || typeof j.expires_at !== "string") {
    return { ok: false, error: "invalid" };
  }
  const session: Session = { token: j.access_token, role: j.role, email: email.trim().toLowerCase(), expiresAt: j.expires_at };
  save(session, false);
  return { ok: true, session };
}

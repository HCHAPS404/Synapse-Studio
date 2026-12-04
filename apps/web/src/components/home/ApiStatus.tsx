"use client";

// Core API health, read in the browser through the same-origin `/core` proxy so the page
// itself stays static and never waits on Render.
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { StatusDot } from "@/components/ui";
import styles from "./home.module.css";

type Status =
  | { kind: "checking" }
  | { kind: "online"; version: string; latency: number | null }
  | { kind: "degraded" }
  | { kind: "offline" };

export function ApiStatus() {
  const t = useTranslations("home.api");
  const [status, setStatus] = useState<Status>({ kind: "checking" });
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const r = await fetch("/core/health", { cache: "no-store", signal: AbortSignal.timeout(8000) });
        const body: unknown = await r.json();
        const ok = typeof body === "object" && body !== null && (body as { status?: unknown }).status === "ok";
        const db = (body as { database?: { status?: unknown; latency_ms?: unknown } }).database;
        const version = String((body as { version?: unknown }).version ?? "");
        if (!alive) return;
        if (r.ok && ok && db?.status === "ok") {
          setStatus({ kind: "online", version, latency: typeof db.latency_ms === "number" ? Math.round(db.latency_ms) : null });
        } else setStatus({ kind: r.ok ? "degraded" : "offline" });
      } catch {
        if (alive) setStatus({ kind: "offline" });
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const text =
    status.kind === "online"
      ? status.latency === null
        ? t("online", { version: status.version })
        : t("onlineLatency", { version: status.version, ms: status.latency })
      : t(status.kind);
  return (
    <span className={styles.api} role="status">
      <StatusDot state={status.kind} />
      <span>
        {t("label")}: {text}
      </span>
    </span>
  );
}

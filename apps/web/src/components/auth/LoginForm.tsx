"use client";

// Log in (L-R1), continue without an account (L-R2), log out (L-R4).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { guest, login, logout, useSession, type AuthError } from "@/lib/auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import styles from "./auth.module.css";

export function LoginForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const session = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthError | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await login(email, password, keep);
    setBusy(false);
    if (r.ok) router.push("/projects");
    else {
      setError(r.error);
      setPassword("");
    }
  };

  const asGuest = async () => {
    setBusy(true);
    setError(null);
    const r = await guest();
    setBusy(false);
    // Offline or the server is down: the IDE and the lab still work without an account.
    if (r.ok || r.error === "unreachable" || r.error === "unavailable") router.push("/projects");
    else setError(r.error);
  };

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <div className={styles.head}>
          <h1 className="type-ui-24" style={{ margin: 0 }}>SYNAPSE Studio</h1>
          <ThemeToggle />
        </div>
        {session ? (
          <>
            <p>{t("signedInAs", { who: session.email ?? t("guest"), role: session.role })}</p>
            <div className={styles.actions}>
              <Link href="/projects" className="btn-primary" style={{ padding: "6px 12px", borderRadius: 8, textDecoration: "none" }}>
                {t("toProjects")}
              </Link>
              <button onClick={logout}>{t("logout")}</button>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => void submit(e)} noValidate>
            <h2 className="type-ui-16">{t("title")}</h2>
            <label className={styles.field}>
              {t("email")}
              <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={error === "credentials"} />
            </label>
            <label className={styles.field}>
              {t("password")}
              <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={error === "credentials"} />
            </label>
            <label className={styles.check}>
              <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> {t("keep")}
            </label>
            {error && <p role="alert">△ {t(`errors.${error}`)}</p>}
            <div className={styles.actions}>
              <button type="submit" className="btn-primary" disabled={busy || !email || !password}>
                {busy ? t("busy") : t("login")}
              </button>
              <button type="button" onClick={() => void asGuest()} disabled={busy}>
                {t("guestButton")}
              </button>
            </div>
            <p className={styles.muted}>{t("noSignup")}</p>
          </form>
        )}
        <p className={styles.muted}>{t("note")}</p>
      </div>
    </main>
  );
}

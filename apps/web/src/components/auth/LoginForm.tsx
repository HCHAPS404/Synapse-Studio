"use client";

// Log in (L-R1), continue without an account (L-R2), log out (L-R4).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { guest, login, logout, useSession, type AuthError } from "@/lib/auth";
import { Alert, Button, ButtonLink, Checkbox, PasswordField, TextField } from "@/components/ui";
import { AuthLayout } from "./AuthLayout";
import styles from "./auth.module.css";

export function LoginForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const session = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState<"login" | "guest" | null>(null);
  const [error, setError] = useState<AuthError | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("login");
    setError(null);
    const r = await login(email, password, keep);
    setBusy(null);
    if (r.ok) router.push("/projects");
    else {
      setError(r.error);
      setPassword("");
    }
  };

  const asGuest = async () => {
    setBusy("guest");
    setError(null);
    const r = await guest();
    setBusy(null);
    // Offline or the server is down: the IDE and the lab still work without an account.
    if (r.ok || r.error === "unreachable" || r.error === "unavailable") router.push("/projects");
    else setError(r.error);
  };

  if (session) {
    return (
      <AuthLayout title={t("title")} subtitle={t("signedInAs", { who: session.email ?? t("guest"), role: session.role })}>
        <div className={styles.stack}>
          <ButtonLink href="/projects" variant="primary" size="lg" block iconRight="arrow">
            {t("toProjects")}
          </ButtonLink>
          <Button size="lg" block icon="logout" onClick={logout}>
            {t("logout")}
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t("title")}
      subtitle={t("subtitle")}
      footer={
        <>
          {t("newHere")} <Link href="/register">{t("createAccount")}</Link>
        </>
      }
    >
      <form onSubmit={(e) => void submit(e)} noValidate className={styles.stack}>
        {error && <Alert tone="error">{t(`errors.${error}`)}</Alert>}
        <TextField
          label={t("email")}
          type="email"
          icon="mail"
          autoComplete="username"
          required
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          invalid={error === "credentials"}
        />
        <PasswordField
          label={t("password")}
          showLabel={t("show")}
          hideLabel={t("hide")}
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          invalid={error === "credentials"}
        />
        <Checkbox label={t("keep")} checked={keep} onChange={(e) => setKeep(e.target.checked)} />
        <Button type="submit" variant="primary" size="lg" block busy={busy === "login"} disabled={busy !== null || !email || !password}>
          {busy === "login" ? t("busy") : t("login")}
        </Button>
      </form>
      <div className={styles.divider}>
        <span>{t("or")}</span>
      </div>
      <Button size="lg" block icon="user" busy={busy === "guest"} disabled={busy !== null} onClick={() => void asGuest()}>
        {t("guestButton")}
      </Button>
      <p className={styles.hint}>{t("guestHint")}</p>
    </AuthLayout>
  );
}

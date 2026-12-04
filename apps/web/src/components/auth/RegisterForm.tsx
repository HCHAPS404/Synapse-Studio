"use client";

// Sign-up (web-auth L-R6). The Core API decides whether sign-up exists: the form reads the
// server's OpenAPI document first and, when the route is missing, offers the guest path.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/Icon";
import { Alert, Button, Checkbox, PasswordField, Spinner, TextField } from "@/components/ui";
import { guest, passwordRules, register, signupStatus, type AuthError } from "@/lib/auth";
import { AuthLayout } from "./AuthLayout";
import styles from "./auth.module.css";

export function RegisterForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const [status, setStatus] = useState<"checking" | "open" | "closed" | "unknown">("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [ack, setAck] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState<"register" | "guest" | null>(null);
  const [error, setError] = useState<AuthError | null>(null);

  useEffect(() => {
    let alive = true;
    void signupStatus().then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, []);

  const rules = passwordRules(password);
  const strong = rules.length && rules.letter && rules.digit;
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const mismatch = confirm !== "" && confirm !== password;
  const closed = status === "closed";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!emailOk || !strong || mismatch || confirm === "" || !ack || closed) return;
    setBusy("register");
    setError(null);
    const r = await register(email, password);
    setBusy(null);
    if (r.ok) router.push("/projects");
    else setError(r.error);
  };

  const asGuest = async () => {
    setBusy("guest");
    const r = await guest();
    setBusy(null);
    if (r.ok || r.error === "unreachable" || r.error === "unavailable") router.push("/projects");
    else setError(r.error);
  };

  return (
    <AuthLayout
      title={t("register.title")}
      subtitle={t("register.subtitle")}
      footer={
        <>
          {t("haveAccount")} <Link href="/login">{t("login")}</Link>
        </>
      }
    >
      {status === "checking" && (
        <p className={styles.checking} role="status">
          <Spinner />
          {t("register.checking")}
        </p>
      )}
      {closed && <Alert tone="info" title={t("register.closedTitle")}>{t("register.closedBody")}</Alert>}
      {status === "unknown" && <Alert tone="warning" title={t("register.unknownTitle")}>{t("register.unknownBody")}</Alert>}
      {error && <Alert tone="error">{t(`errors.${error}`)}</Alert>}

      <form onSubmit={(e) => void submit(e)} noValidate className={styles.stack}>
        <fieldset disabled={closed || busy !== null} className={styles.fieldset}>
          <TextField
            label={t("register.email")}
            type="email"
            icon="mail"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={tried && !emailOk ? t("errors.invalidEmail") : null}
          />
          <PasswordField
            label={t("register.password")}
            showLabel={t("show")}
            hideLabel={t("hide")}
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            invalid={tried && !strong}
            hint={
              <span className={styles.rules}>
                <span>{t("register.rules.label")}</span>
                {(["length", "letter", "digit"] as const).map((k) => (
                  <span key={k} data-ok={rules[k]}>
                    <Icon name={rules[k] ? "check" : "close"} size={12} />
                    {t(`register.rules.${k}`)}
                  </span>
                ))}
              </span>
            }
          />
          <PasswordField
            label={t("register.confirm")}
            showLabel={t("show")}
            hideLabel={t("hide")}
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={mismatch || (tried && confirm === "") ? t("register.mismatch") : null}
          />
          <Checkbox label={t("register.ack")} checked={ack} onChange={(e) => setAck(e.target.checked)} aria-invalid={tried && !ack ? true : undefined} />
          <Button type="submit" variant="primary" size="lg" block busy={busy === "register"}>
            {busy === "register" ? t("register.busy") : t("register.submit")}
          </Button>
        </fieldset>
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

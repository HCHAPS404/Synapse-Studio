"use client";

// "Log in", or the signed-in account in a menu with "Log out" (L-R4).
import { useTranslations } from "next-intl";
import { ButtonLink, Menu } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { logout, useSession } from "@/lib/auth";
import styles from "@/components/shell/shell.module.css";

function initials(email: string | null): string {
  if (!email) return "";
  const name = email.split("@")[0] ?? "";
  const parts = name.split(/[._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "")).toUpperCase();
}

export function AccountMenu({ className }: { className?: string }) {
  const t = useTranslations("shell.account");
  const ta = useTranslations("auth");
  const session = useSession();
  if (!session) {
    return (
      <ButtonLink href="/login" variant="ghost" size="sm" icon="login" className={className}>
        {t("login")}
      </ButtonLink>
    );
  }
  const role = ta.has(`roles.${session.role}`) ? ta(`roles.${session.role}`) : session.role;
  const who = session.email ?? t("guest");
  return (
    <Menu
      className={className}
      label={t("menu")}
      trigger={(p) => (
        <button type="button" className={styles.avatarButton} aria-label={t("menuFor", { who })} {...p}>
          <span className={styles.avatar} data-guest={!session.email}>
            {session.email ? initials(session.email) : <Icon name="user" size={14} />}
          </span>
          <Icon name="chevronDown" size={14} />
        </button>
      )}
      entries={[
        { kind: "header", id: "who", title: who, detail: t("role", { role }) },
        { kind: "separator", id: "s1" },
        { kind: "item", id: "projects", label: t("projects"), icon: "grid", href: "/projects" },
        { kind: "separator", id: "s2" },
        { kind: "item", id: "logout", label: t("logout"), icon: "logout", onSelect: logout },
      ]}
    />
  );
}

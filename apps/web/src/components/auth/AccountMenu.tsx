"use client";

// "Log in", or the signed-in account with "Log out" (L-R4).
import Link from "next/link";
import { useTranslations } from "next-intl";
import { logout, useSession } from "@/lib/auth";

export function AccountMenu({ className }: { className?: string }) {
  const t = useTranslations("auth");
  const session = useSession();
  if (!session) {
    return (
      <Link href="/login" className={className} style={{ textDecoration: "none" }}>
        {t("login")}
      </Link>
    );
  }
  return (
    <span className={className} style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
      <span title={t("roleIs", { role: session.role })}>
        ● {session.email ?? t("guest")} · {t.has(`roles.${session.role}`) ? t(`roles.${session.role}`) : session.role}
      </span>
      <button className="btn-ghost" onClick={logout}>
        {t("logout")}
      </button>
    </span>
  );
}

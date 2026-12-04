"use client";

// Shared layout of /login and /register (DS-R7): a brand panel with what the product
// does, and the form on the right.
import Link from "next/link";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@/components/Icon";
import { Logo } from "@/components/ui";
import { ThemeToggle } from "@/components/ThemeToggle";
import styles from "./auth.module.css";

const POINTS: { id: "verify" | "simulate" | "build"; icon: IconName }[] = [
  { id: "verify", icon: "shield" },
  { id: "simulate", icon: "cube" },
  { id: "build", icon: "build" },
];

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  const t = useTranslations("auth");
  return (
    <div className={styles.page}>
      <aside className={styles.brand}>
        <Logo />
        <div className={styles.brandBody}>
          <h2>{t("brand.title")}</h2>
          <ul>
            {POINTS.map((p) => (
              <li key={p.id}>
                <span className={styles.pointIcon}>
                  <Icon name={p.icon} size={16} />
                </span>
                {t(`brand.${p.id}`)}
              </li>
            ))}
          </ul>
        </div>
        <p className={styles.brandNote}>
          <Icon name="shield" size={14} />
          {t("note")}
        </p>
      </aside>
      <main className={styles.formSide}>
        <div className={styles.formTop}>
          <Link href="/" className={styles.back}>
            <Icon name="chevronLeft" size={14} />
            {t("back")}
          </Link>
          <ThemeToggle />
        </div>
        <div className={styles.card}>
          <span className={styles.mobileLogo}>
            <Logo />
          </span>
          <h1>{title}</h1>
          <p className={styles.subtitle}>{subtitle}</p>
          {children}
        </div>
        {footer && <div className={styles.formFoot}>{footer}</div>}
      </main>
    </div>
  );
}

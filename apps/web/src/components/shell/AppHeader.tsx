"use client";

// One header for Projects, Editor, Lab and Assistant (DS-R4): logo, section tabs, breadcrumb,
// page actions, command search, detail level, theme and account.
import Link from "next/link";
import { Fragment, useSyncExternalStore, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@/components/Icon";
import { Kbd, Logo } from "@/components/ui";
import { DetailsToggle } from "@/components/DetailsToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { openPalette } from "@/lib/commands";
import styles from "./shell.module.css";

export type Section = "projects" | "editor" | "lab" | "assistant";

const SECTIONS: { id: Section; icon: IconName; path: string }[] = [
  { id: "projects", icon: "grid", path: "/projects" },
  { id: "editor", icon: "code", path: "/ide" },
  { id: "lab", icon: "cube", path: "/lab" },
  { id: "assistant", icon: "spark", path: "/assistant" },
];

export interface Crumb {
  label: string;
  href?: string;
}

const noop = () => () => undefined;
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

export function AppHeader({
  current,
  projectId,
  crumbs,
  actions,
}: {
  current?: Section;
  /** Carried to the Editor and Lab tabs so they stay on the open project. */
  projectId?: string | null;
  crumbs?: Crumb[];
  actions?: ReactNode;
}) {
  const t = useTranslations("shell");
  const mac = useSyncExternalStore(noop, isMac, () => false);
  const href = (s: (typeof SECTIONS)[number]) =>
    projectId && s.id !== "projects" ? `${s.path}?project=${encodeURIComponent(projectId)}` : s.path;
  return (
    <header className={styles.header}>
      <Logo />
      <nav aria-label={t("sections")} className={styles.sections}>
        {SECTIONS.map((s) => (
          <Link key={s.id} href={href(s)} className={styles.section} aria-current={current === s.id ? "page" : undefined}>
            <Icon name={s.icon} size={16} />
            <span>{t(s.id)}</span>
          </Link>
        ))}
      </nav>
      {crumbs && crumbs.length > 0 && (
        <nav aria-label={t("breadcrumb")} className={styles.crumbs}>
          {crumbs.map((c, i) => (
            <Fragment key={`${c.label}${i}`}>
              <Icon name="chevronRight" size={14} aria-hidden="true" />
              {c.href ? (
                <Link href={c.href}>{c.label}</Link>
              ) : (
                <span aria-current={i === crumbs.length - 1 ? "location" : undefined}>{c.label}</span>
              )}
            </Fragment>
          ))}
        </nav>
      )}
      <span className={styles.spacer} />
      {actions && <div className={styles.headerActions}>{actions}</div>}
      <button type="button" className={styles.search} onClick={openPalette} aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}>
        <Icon name="search" size={15} />
        <span className={styles.searchText}>{t("search")}</span>
        <Kbd>{mac ? "⌘K" : "Ctrl K"}</Kbd>
      </button>
      <DetailsToggle className={styles.mode} />
      <ThemeToggle />
      <AccountMenu />
    </header>
  );
}

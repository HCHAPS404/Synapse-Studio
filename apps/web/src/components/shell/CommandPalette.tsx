"use client";

// Command palette (DS-R5): Ctrl+K / ⌘K or the header search. Global commands plus the
// ones the current page registers (useCommands). Combobox + listbox pattern.
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/Icon";
import { Kbd, useFocusTrap } from "@/components/ui";
import { logout, useSession } from "@/lib/auth";
import { onOpenPalette, rankCommands, useRegisteredCommands, type Command } from "@/lib/commands";
import { setDetails, useDetails } from "@/lib/details";
import { toggleTheme } from "@/lib/theme";
import styles from "./shell.module.css";

export function CommandPalette() {
  const t = useTranslations("shell.palette");
  const router = useRouter();
  const session = useSession();
  const details = useDetails();
  const page = useRegisteredCommands();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    const show = () => {
      setQuery("");
      setActive(0);
      setOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) setOpen(false);
        else show();
      }
    };
    window.addEventListener("keydown", onKey);
    const off = onOpenPalette(show);
    return () => {
      window.removeEventListener("keydown", onKey);
      off();
    };
  }, [open]);

  useFocusTrap(open, box, () => setOpen(false));

  const global = useMemo<Command[]>(() => {
    const go = (href: string) => () => router.push(href);
    const nav = t("groups.navigate");
    const view = t("groups.view");
    const account = t("groups.account");
    const list: Command[] = [
      { id: "go.home", group: nav, title: t("cmd.home"), icon: "home", run: go("/"), keywords: "start landing inicio" },
      { id: "go.projects", group: nav, title: t("cmd.projects"), icon: "grid", run: go("/projects"), keywords: "proyectos open" },
      { id: "go.editor", group: nav, title: t("cmd.editor"), icon: "code", run: go("/ide"), keywords: "ide code editor código" },
      { id: "go.back", group: nav, title: t("cmd.back"), icon: "chevronLeft", run: () => router.back(), keywords: "previous atras anterior volver" },
      { id: "go.lab", group: nav, title: t("cmd.lab"), icon: "cube", run: go("/lab"), keywords: "twin 3d simulator laboratorio" },
      { id: "go.assistant", group: nav, title: t("cmd.assistant"), icon: "spark", run: go("/assistant"), keywords: "ai chat model propose ia asistente" },
      { id: "view.theme", group: view, title: t("cmd.theme"), icon: "sun", run: toggleTheme, keywords: "dark light tema" },
      {
        id: "view.details",
        group: view,
        title: details ? t("cmd.simple") : t("cmd.technical"),
        icon: "sliders",
        run: () => setDetails(!details),
        keywords: "details expert beginner detalles",
      },
    ];
    if (session) list.push({ id: "account.logout", group: account, title: t("cmd.logout"), icon: "logout", run: logout });
    else {
      list.push({ id: "account.login", group: account, title: t("cmd.login"), icon: "login", run: go("/login") });
      list.push({ id: "account.register", group: account, title: t("cmd.register"), icon: "user", run: go("/register") });
    }
    return list;
  }, [t, router, session, details]);

  // Page commands first: they are what the user is doing now.
  const results = useMemo(() => rankCommands(query, [...page, ...global]), [query, page, global]);
  const current = Math.min(active, Math.max(results.length - 1, 0));

  if (!open) return null;

  const runAt = (i: number) => {
    const c = results[i];
    if (!c) return;
    setOpen(false);
    c.run();
  };

  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = results.length || 1;
      setActive((current + (e.key === "ArrowDown" ? 1 : -1) + n) % n);
    } else if (e.key === "Enter") {
      e.preventDefault();
      runAt(current);
    }
  };

  // Group headings only for the unfiltered list (filtered results are ranked, not grouped).
  const heads = results.map((c, i) => (query === "" && (i === 0 || results[i - 1]?.group !== c.group) ? c.group : null));
  return (
    <div className={styles.paletteScrim} onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div ref={box} className={styles.palette} role="dialog" aria-modal="true" aria-label={t("label")}>
        <div className={styles.paletteInput}>
          <Icon name="search" size={18} />
          <input
            data-autofocus
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={results[current] ? `${listId}-${current}` : undefined}
            aria-autocomplete="list"
            placeholder={t("placeholder")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKey}
          />
          <Kbd>Esc</Kbd>
        </div>
        <ul id={listId} role="listbox" aria-label={t("label")} className={styles.paletteList}>
          {results.length === 0 && <li className={styles.paletteEmpty}>{t("empty")}</li>}
          {results.map((c, i) => {
            const head = heads[i];
            return (
              <li key={c.id} role="presentation">
                {head && (
                  <div className={styles.paletteGroup} aria-hidden="true">
                    {head}
                  </div>
                )}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === current}
                  className={styles.paletteItem}
                  onMouseMove={() => i !== current && setActive(i)}
                  onClick={() => runAt(i)}
                >
                  <Icon name={c.icon ?? "arrow"} size={16} />
                  <span className={styles.paletteTitle}>{c.title}</span>
                  {query !== "" && <span className={styles.paletteMeta}>{c.group}</span>}
                  {c.shortcut && <Kbd>{c.shortcut}</Kbd>}
                </div>
              </li>
            );
          })}
        </ul>
        <div className={styles.paletteFoot}>
          <span>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> {t("move")}
          </span>
          <span>
            <Kbd>Enter</Kbd> {t("run")}
          </span>
          <span>
            <Kbd>Esc</Kbd> {t("close")}
          </span>
        </div>
      </div>
    </div>
  );
}

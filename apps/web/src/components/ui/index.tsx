"use client";

// Primitives of the design system (spec web-design-system DS-R3). Keyboard and focus
// behaviour live here so every page gets them; styles are in ui.module.css (tokens only).
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Icon, type IconName } from "@/components/Icon";
import styles from "./ui.module.css";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

interface ButtonLook {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  iconRight?: IconName;
  block?: boolean;
  busy?: boolean;
}

const iconSize = (size: Size) => (size === "lg" ? 18 : size === "sm" ? 14 : 16);

function look({ variant = "secondary", size = "md", block }: ButtonLook, className?: string) {
  return cx(styles.btn, styles[variant], size !== "md" && styles[size], block && styles.block, className);
}

function Content({ icon, iconRight, size = "md", busy, children }: ButtonLook & { children?: ReactNode }) {
  return (
    <>
      {busy ? <span className={styles.spinner} aria-hidden="true" /> : icon && <Icon name={icon} size={iconSize(size)} />}
      {children}
      {iconRight && <Icon name={iconRight} size={iconSize(size)} />}
    </>
  );
}

export function Button({
  variant,
  size,
  icon,
  iconRight,
  block,
  busy,
  className,
  children,
  type = "button",
  ...rest
}: ButtonLook & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={look({ variant, size, block }, className)} aria-busy={busy || undefined} {...rest}>
      <Content icon={icon} iconRight={iconRight} size={size} busy={busy}>
        {children}
      </Content>
    </button>
  );
}

export function ButtonLink({
  href,
  variant,
  size,
  icon,
  iconRight,
  block,
  className,
  children,
  ...rest
}: ButtonLook & { href: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const external = /^https?:/.test(href);
  const cls = look({ variant, size, block }, className);
  if (external) {
    return (
      <a href={href} className={cls} rel="noreferrer" target="_blank" {...rest}>
        <Content icon={icon} iconRight={iconRight} size={size}>
          {children}
        </Content>
      </a>
    );
  }
  return (
    <Link href={href} className={cls} {...rest}>
      <Content icon={icon} iconRight={iconRight} size={size}>
        {children}
      </Content>
    </Link>
  );
}

/** An icon-only button. `label` is its accessible name and its tooltip. */
export function IconButton({
  icon,
  label,
  size = "md",
  variant = "ghost",
  tipSide,
  className,
  type = "button",
  ...rest
}: { icon: IconName; label: string; size?: Size; variant?: Variant; tipSide?: "top" | "bottom" } & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "children"
>) {
  return (
    <button
      type={type}
      aria-label={label}
      data-tip={label}
      data-tip-side={tipSide}
      className={cx(look({ variant, size }), styles.iconBtn, className)}
      {...rest}
    >
      <Icon name={icon} size={iconSize(size)} />
    </button>
  );
}

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  icon?: IconName;
  trailing?: ReactNode;
  /** Text on the right of the label (e.g. a link). */
  aside?: ReactNode;
  size?: "md" | "lg";
  /** Marks the field invalid when the message is shown elsewhere (e.g. a form alert). */
  invalid?: boolean;
}

export function TextField({ label, hint, error, icon, trailing, aside, size = "lg", invalid, id, className, ...rest }: FieldProps) {
  const auto = useId();
  const inputId = id ?? auto;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cx(styles.field, className)}>
      <span className={styles.label}>
        <label htmlFor={inputId}>{label}</label>
        {aside}
      </span>
      <span className={styles.control} data-icon={!!icon} data-trailing={!!trailing} data-size={size}>
        {icon && (
          <span className={styles.leading}>
            <Icon name={icon} size={16} />
          </span>
        )}
        <input id={inputId} aria-invalid={error || invalid ? true : undefined} aria-describedby={describedBy} {...rest} />
        {trailing && <span className={styles.trailing}>{trailing}</span>}
      </span>
      {error ? (
        <p id={errorId} className={styles.fieldError}>
          <Icon name="error" size={14} />
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className={styles.hint}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function PasswordField({ showLabel, hideLabel, ...rest }: FieldProps & { showLabel: string; hideLabel: string }) {
  const [shown, setShown] = useState(false);
  return (
    <TextField
      {...rest}
      type={shown ? "text" : "password"}
      icon={rest.icon ?? "lock"}
      trailing={
        <IconButton
          icon={shown ? "eyeOff" : "eye"}
          label={shown ? hideLabel : showLabel}
          size="sm"
          tipSide="top"
          aria-pressed={shown}
          onClick={() => setShown((s) => !s)}
        />
      }
    />
  );
}

export function Checkbox({
  label,
  description,
  className,
  ...rest
}: { label: ReactNode; description?: ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  return (
    <label className={cx(styles.check, className)}>
      <input type="checkbox" {...rest} />
      <span>
        {description ? <strong>{label}</strong> : label}
        {description}
      </span>
    </label>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

/** A single-choice switch (radio group); arrows move the choice. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    const o = options[next];
    if (o) {
      onChange(o.value);
      refs.current[next]?.focus();
    }
  };
  return (
    <div role="radiogroup" aria-label={label} className={cx(styles.segmented, className)}>
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          className={styles.segment}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {o.icon && <Icon name={o.icon} size={14} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export type Tone = "neutral" | "accent" | "success" | "warning" | "error" | "info";

export function Badge({
  tone = "neutral",
  dot,
  icon,
  children,
  className,
  title,
}: {
  tone?: Tone;
  /** A coloured dot before the text (e.g. `var(--color-device-mcu)`). */
  dot?: string;
  icon?: IconName;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span className={cx(styles.badge, className)} data-tone={tone} title={title}>
      {dot && <span className={styles.badgeDot} style={{ ["--dot" as string]: dot }} aria-hidden="true" />}
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className={styles.kbd}>{children}</kbd>;
}

const ALERT_ICON: Record<Exclude<Tone, "neutral" | "accent">, IconName> = {
  error: "error",
  warning: "warning",
  info: "info",
  success: "success",
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: Exclude<Tone, "neutral" | "accent">;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx(styles.alert, className)} data-tone={tone} role={tone === "error" ? "alert" : "status"}>
      <Icon name={ALERT_ICON[tone]} size={16} />
      <div>
        {title && <strong>{title}</strong>}
        {children && (typeof children === "string" ? <p>{children}</p> : children)}
      </div>
    </div>
  );
}

export function PanelHeader({ title, actions, id, className }: { title: ReactNode; actions?: ReactNode; id?: string; className?: string }) {
  return (
    <div className={cx(styles.panelHeader, className)}>
      <h2 className={styles.panelTitle} id={id}>
        {title}
      </h2>
      {actions && <div className={styles.panelActions}>{actions}</div>}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return <span className={styles.spinner} role={label ? "status" : undefined} aria-label={label} />;
}

export function StatusDot({ state }: { state: "online" | "degraded" | "offline" | "checking" }) {
  return <span className={styles.dot} data-state={state} aria-hidden="true" />;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keeps Tab inside `root` and returns focus to the opener on close. */
export function useFocusTrap(open: boolean, root: RefObject<HTMLElement | null>, onEscape: () => void) {
  const escape = useRef(onEscape);
  useEffect(() => {
    escape.current = onEscape;
  });
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const el = root.current;
    const first = el?.querySelector<HTMLElement>("[autofocus], [data-autofocus]") ?? el?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        escape.current();
        return;
      }
      if (e.key !== "Tab" || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      const head = items[0];
      const tail = items.at(-1);
      if (!head || !tail) return;
      if (e.shiftKey && document.activeElement === head) {
        e.preventDefault();
        tail.focus();
      } else if (!e.shiftKey && document.activeElement === tail) {
        e.preventDefault();
        head.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      opener?.focus?.();
    };
  }, [open, root]);
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  headerAside,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "md" | "lg";
  headerAside?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(open, ref, onClose);
  if (!open) return null;
  return (
    <div className={styles.scrim} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.dialog} data-size={size}>
        <div className={styles.dialogHead}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id={titleId}>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          {headerAside}
        </div>
        <div className={styles.dialogBody}>{children}</div>
        {footer && <div className={styles.dialogFoot}>{footer}</div>}
      </div>
    </div>
  );
}

export type MenuEntry =
  | { kind: "item"; id: string; label: string; icon?: IconName; onSelect?: () => void; href?: string; danger?: boolean }
  | { kind: "separator"; id: string }
  | { kind: "header"; id: string; title: ReactNode; detail?: ReactNode };

/** A button that opens a list of actions (role="menu"); arrows move, Escape closes. */
export function Menu({
  trigger,
  label,
  entries,
  align = "end",
  className,
}: {
  trigger: (props: { "aria-expanded": boolean; "aria-haspopup": "menu"; onClick: () => void; onKeyDown: (e: KeyboardEvent) => void }) => ReactNode;
  label: string;
  entries: MenuEntry[];
  align?: "start" | "end";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const items = () => [...(list.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, close]);

  const onListKey = (e: KeyboardEvent) => {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      (wrap.current?.querySelector("[aria-haspopup]") as HTMLElement | null)?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = all.length;
      all[(at + (e.key === "ArrowDown" ? 1 : -1) + n) % n]?.focus();
    } else if (e.key === "Tab") close();
  };

  return (
    <div ref={wrap} className={cx(styles.menuWrap, className)}>
      {trigger({
        "aria-expanded": open,
        "aria-haspopup": "menu",
        onClick: () => setOpen((o) => !o),
        onKeyDown: (e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        },
      })}
      {open && (
        <ul ref={list} role="menu" aria-label={label} className={styles.menu} data-align={align} onKeyDown={onListKey}>
          {entries.map((e) => {
            if (e.kind === "separator") return <li key={e.id} role="separator" className={styles.menuSep} />;
            if (e.kind === "header")
              return (
                <li key={e.id} role="presentation" className={styles.menuHeader}>
                  <strong>{e.title}</strong>
                  {e.detail}
                </li>
              );
            const inner = (
              <>
                {e.icon && <Icon name={e.icon} size={16} />}
                {e.label}
              </>
            );
            return (
              <li key={e.id} role="none">
                {e.href ? (
                  <Link role="menuitem" href={e.href} className={styles.menuItem} data-danger={e.danger} onClick={close}>
                    {inner}
                  </Link>
                ) : (
                  <button
                    role="menuitem"
                    type="button"
                    className={styles.menuItem}
                    data-danger={e.danger}
                    onClick={() => {
                      close();
                      e.onSelect?.();
                    }}
                  >
                    {inner}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** The product mark (three linked nodes) and the word mark. */
export function Logo({ href = "/", compact, label = "SYNAPSE Studio" }: { href?: string; compact?: boolean; label?: string }) {
  return (
    <Link href={href} className={styles.logo} aria-label={compact ? label : undefined}>
      <LogoMark size={22} />
      {!compact && (
        <span className={styles.logoWord}>
          SYNAPSE<span>Studio</span>
        </span>
      )}
    </Link>
  );
}

export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg className={styles.logoMark} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="14" fill="var(--color-bg-raised)" stroke="var(--color-border-subtle)" strokeWidth="2" />
      <path d="M26 22h12M24.6 26.6l5 12.8M39.4 26.6l-5 12.8" stroke="var(--color-focus-ring)" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="20" cy="22" r="6" fill="none" stroke="var(--color-accent-default)" strokeWidth="3.2" />
      <circle cx="44" cy="22" r="6" fill="none" stroke="var(--color-accent-default)" strokeWidth="3.2" />
      <circle cx="32" cy="44" r="6" fill="var(--color-accent-default)" />
    </svg>
  );
}

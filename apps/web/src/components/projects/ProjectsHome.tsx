"use client";

// Projects (P-R1, P-R2, P-R5): the project list, the new-project wizard with devices,
// import and export, on the design-system primitives (DS-R8).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  createProject,
  deleteProject,
  duplicateProject,
  exportZip,
  importZip,
  listProjects,
  saveProject,
  toIdent,
  type DeviceKind,
  type Project,
  type ProjectDevice,
  type Template,
} from "@/lib/projects";
import { friendlyName, loadTargets, simLevel, type TargetIndex } from "@/lib/targets";
import { useCommands, type Command } from "@/lib/commands";
import { AppHeader } from "@/components/shell/AppHeader";
import { Icon, type IconName } from "@/components/Icon";
import { Alert, Badge, Button, ButtonLink, Dialog, IconButton, Menu, TextField } from "@/components/ui";
import styles from "./projects.module.css";

const KINDS: DeviceKind[] = ["mcu", "plc", "fpga", "robot", "host"];
const KIND_ICON: Record<DeviceKind, IconName> = { mcu: "mcu", plc: "plc", fpga: "fpga", robot: "robot", host: "host" };
const kindColor = (k: DeviceKind) => `var(--color-device-${k})`;

interface CatalogItem {
  kind: DeviceKind;
  type: string;
  detail: string;
  /** False when `neuron cell check` has no manifest for it yet. */
  inCells: boolean;
}

function catalog(t: TargetIndex): CatalogItem[] {
  const manifests = new Set(t.devices.map((d) => d.target ?? d.name));
  const boards: CatalogItem[] = t.boards.map((b) => ({
    kind: b.kind,
    type: b.name,
    detail: `${b.chip} · ${simLevel(b.chip) === "cycle" ? "firmware" : "program"}`,
    inCells: manifests.has(b.name),
  }));
  const others: CatalogItem[] = t.devices
    .filter((d) => d.kind !== "mcu" && KINDS.includes(d.kind as DeviceKind))
    .map((d) => ({ kind: d.kind as DeviceKind, type: d.name, detail: d.dialects.join(", "), inCells: true }));
  return [...boards, ...others];
}

function download(name: string, data: Uint8Array) {
  const url = URL.createObjectURL(new Blob([data.slice().buffer], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

const STEPS = ["name", "template", "devices", "review"] as const;
type Step = (typeof STEPS)[number];

function Wizard({ targets, onCreate, onCancel }: { targets: TargetIndex; onCreate: (p: Project) => void; onCancel: () => void }) {
  const t = useTranslations("projects.wizard");
  const tk = useTranslations("projects.kinds");
  const [step, setStep] = useState<Step>("name");
  const [tried, setTried] = useState(false);
  const [name, setName] = useState("my_project");
  const [template, setTemplate] = useState<Template>("blink");
  const [kind, setKind] = useState<DeviceKind>("mcu");
  const [devices, setDevices] = useState<ProjectDevice[]>([]);
  const items = useMemo(() => catalog(targets), [targets]);
  const index = STEPS.indexOf(step);

  const add = (item: CatalogItem) => {
    const base = toIdent(item.kind === "mcu" ? (item.type.split("_")[0] ?? "mcu") : item.kind);
    let id = base;
    for (let i = 2; devices.some((d) => d.id === id); i++) id = `${base}${i}`;
    setDevices([...devices, { id, kind: item.kind, type: item.type }]);
  };

  const rename = (i: number, id: string) => setDevices(devices.map((d, j) => (j === i ? { ...d, id: toIdent(id) } : d)));
  const duplicateIds = new Set(devices.map((d) => d.id).filter((id, i, all) => all.indexOf(id) !== i));

  // One validation message per step, shown after Next is pressed (Figma 3B).
  const problem: string | null =
    step === "name" && name.trim() === ""
      ? t("errors.name")
      : (step === "devices" || step === "review") && devices.length === 0
        ? t("errors.devices")
        : step === "review" && duplicateIds.size > 0
          ? t("duplicate")
          : null;

  const next = () => {
    setTried(true);
    if (problem) return;
    setTried(false);
    if (step === "review") onCreate(createProject(name.trim(), template, devices, targets));
    else setStep(STEPS[index + 1] as Step);
  };
  const back = () => {
    setTried(false);
    if (index === 0) onCancel();
    else setStep(STEPS[index - 1] as Step);
  };

  return (
    <Dialog
      open
      onClose={onCancel}
      size="lg"
      title={t("title")}
      description={t("stepOf", { n: index + 1, total: STEPS.length })}
      headerAside={<IconButton icon="close" label={t("cancel")} onClick={onCancel} />}
      footer={
        <>
          <Button onClick={back} icon={index === 0 ? undefined : "chevronLeft"}>
            {index === 0 ? t("cancel") : t("back")}
          </Button>
          <Button variant="primary" onClick={next} iconRight={step === "review" ? "check" : "chevronRight"}>
            {step === "review" ? t("create") : t("next")}
          </Button>
        </>
      }
    >
      <ol className={styles.steps}>
        {STEPS.map((s, i) => (
          <li key={s} data-state={i < index ? "done" : i === index ? "current" : "upcoming"} aria-current={i === index ? "step" : undefined}>
            <span className={styles.stepDot}>{i < index ? <Icon name="check" size={12} /> : i + 1}</span>
            <span>
              {t(`steps.${s}`)}
              <span className="sr-only"> · {i < index ? t("completed") : i === index ? t("current") : t("upcoming")}</span>
            </span>
          </li>
        ))}
      </ol>

      {step === "name" && (
        <TextField label={t("name")} value={name} onChange={(e) => setName(e.target.value)} autoFocus invalid={tried && !!problem} icon="files" />
      )}

      {step === "template" && (
        <fieldset className={styles.options}>
          <legend className="sr-only">{t("template")}</legend>
          {(
            [
              ["blink", "play"],
              ["system", "system"],
              ["blank", "files"],
            ] as const
          ).map(([id, icon]) => (
            <label key={id} className={styles.option} data-selected={template === id}>
              <input type="radio" name="template" className="sr-only" checked={template === id} onChange={() => setTemplate(id)} />
              <span className={styles.optionIcon}>
                <Icon name={icon} size={18} />
              </span>
              <span>
                <strong>{t(`templates.${id}`)}</strong>
                <span className={styles.muted}>{t(`templates.${id}Hint`)}</span>
              </span>
              {template === id && <Icon name="check" size={16} className={styles.optionCheck} />}
            </label>
          ))}
        </fieldset>
      )}

      {step === "devices" && (
        <section aria-label={t("catalog")}>
          <p className={styles.muted}>{t("catalogHint", { count: devices.length })}</p>
          <div role="tablist" className={styles.kinds}>
            {KINDS.map((k) => (
              <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} style={{ ["--kind" as string]: kindColor(k) }}>
                <Icon name={KIND_ICON[k]} size={14} />
                {tk(k)}
                <span className={styles.count}>{devices.filter((d) => d.kind === k).length}</span>
              </button>
            ))}
          </div>
          <ul className={styles.cards}>
            {items
              .filter((i) => i.kind === kind)
              .map((i) => {
                const chosen = devices.filter((d) => d.type === i.type).length;
                return (
                  <li key={i.type}>
                    <button
                      type="button"
                      className={styles.boardCard}
                      data-selected={chosen > 0}
                      style={{ ["--kind" as string]: kindColor(i.kind) }}
                      onClick={() => add(i)}
                      aria-label={t("addDevice", { type: i.type })}
                    >
                      <span className={styles.preview} aria-hidden="true">
                        <Icon name={KIND_ICON[i.kind]} size={22} />
                      </span>
                      <strong>{friendlyName(i.type)}</strong>
                      <span className={styles.cardFoot}>
                        <span className={styles.muted}>{tk(i.kind)}</span>
                        {chosen > 0 && (
                          <Badge tone="accent" icon="check">
                            {t("selected", { count: chosen })}
                          </Badge>
                        )}
                      </span>
                      {!i.inCells && <span className={styles.muted}>{t("noManifest")}</span>}
                    </button>
                  </li>
                );
              })}
          </ul>
        </section>
      )}

      {step === "review" && (
        <section aria-label={t("chosen")}>
          <p className={styles.muted}>{t("reviewHint", { name: name.trim() })}</p>
          <ul className={styles.chosen}>
            {devices.map((d, i) => (
              <li key={i} style={{ ["--kind" as string]: kindColor(d.kind) }}>
                <Icon name={KIND_ICON[d.kind]} size={16} className={styles.kindIcon} />
                <input aria-label={t("deviceName", { type: d.type })} value={d.id} onChange={(e) => rename(i, e.target.value)} aria-invalid={duplicateIds.has(d.id)} className="mono" />
                <span className={styles.muted}>
                  {tk(d.kind)} · {friendlyName(d.type)}
                </span>
                <IconButton icon="close" size="sm" label={t("remove", { id: d.id })} onClick={() => setDevices(devices.filter((_, j) => j !== i))} />
              </li>
            ))}
          </ul>
          {devices.length > 1 && <p className={styles.muted}>{t("systemNote")}</p>}
        </section>
      )}

      {tried && problem && <Alert tone="error">{problem}</Alert>}
    </Dialog>
  );
}

export function ProjectsHome() {
  const router = useRouter();
  const t = useTranslations("projects");
  const tk = useTranslations("projects.kinds");
  const tp = useTranslations("shell.palette");
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [targets, setTargets] = useState<TargetIndex | null>(null);
  const [wizard, setWizard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = () =>
    listProjects()
      .then(setProjects)
      .catch((e: unknown) => setError(String(e)));

  useEffect(() => {
    void refresh();
    loadTargets()
      .then(setTargets)
      .catch((e: unknown) => setError(String(e)));
  }, []);

  const commands = useMemo<Command[]>(
    () => [
      { id: "projects.new", group: tp("groups.project"), title: t("new"), icon: "plus", run: () => setWizard(true), keywords: "create nuevo" },
      { id: "projects.import", group: tp("groups.project"), title: t("import"), icon: "download", run: () => fileInput.current?.click(), keywords: "zip open" },
    ],
    [t, tp],
  );
  useCommands("projects", commands);

  const create = async (p: Project) => {
    await saveProject(p);
    router.push(`/ide?project=${encodeURIComponent(p.id)}`);
  };

  const importFile = async (file: File) => {
    try {
      const p = importZip(new Uint8Array(await file.arrayBuffer()), file.name.replace(/\.zip$/i, ""));
      await saveProject(p);
      await refresh();
    } catch (e) {
      setError(t("importFailed", { message: String(e) }));
    }
  };

  const rename = async (p: Project) => {
    const name = window.prompt(t("renamePrompt"), p.name);
    if (name && name.trim()) {
      await saveProject({ ...p, name: name.trim() });
      await refresh();
    }
  };

  const remove = async (p: Project) => {
    if (window.confirm(t("deleteConfirm", { name: p.name }))) {
      await deleteProject(p.id);
      await refresh();
    }
  };

  const q = query.trim().toLowerCase();
  const shown = (projects ?? []).filter(
    (p) => !q || p.name.toLowerCase().includes(q) || p.devices.some((d) => d.id.includes(q) || d.type.includes(q)),
  );

  return (
    <div className={styles.shell}>
      <AppHeader current="projects" />
      <main className={styles.page}>
        <div className={styles.head}>
          <div>
            <h1>{t("title")}</h1>
            <p className={styles.subtitle}>{t("subtitle")}</p>
          </div>
          <div className={styles.actions}>
            <input
              ref={fileInput}
              type="file"
              accept=".zip,application/zip"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFile(f);
                e.target.value = "";
              }}
            />
            <Button icon="download" onClick={() => fileInput.current?.click()}>
              {t("import")}
            </Button>
            <Button variant="primary" icon="plus" onClick={() => setWizard(true)} disabled={!targets}>
              {t("new")}
            </Button>
          </div>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        {projects && projects.length > 0 && (
          <div className={styles.toolbar}>
            <TextField
              label={t("search")}
              className={styles.search}
              size="md"
              icon="search"
              placeholder={t("searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <span className={styles.muted}>
              <Icon name="lock" size={14} />
              {t("count", { count: projects.length })} · {t("stored")}
            </span>
          </div>
        )}

        {projects && projects.length === 0 && (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <Icon name="grid" size={26} />
            </span>
            <h2>{t("emptyTitle")}</h2>
            <p>{t("empty")}</p>
            <div className={styles.emptyActions}>
              <Button variant="primary" icon="plus" onClick={() => setWizard(true)} disabled={!targets}>
                {t("new")}
              </Button>
              <ButtonLink href="/lab" icon="cube">
                {t("openLab")}
              </ButtonLink>
            </div>
          </div>
        )}

        {projects && projects.length > 0 && shown.length === 0 && <p className={styles.noMatch}>{t("noMatch", { query })}</p>}

        <ul className={styles.grid}>
          {shown.map((p) => (
            <li key={p.id} className={styles.card}>
              <div className={styles.cardKinds} aria-hidden="true">
                {p.devices.map((d, i) => (
                  <span key={i} style={{ background: kindColor(d.kind) }} />
                ))}
              </div>
              <Link href={`/ide?project=${encodeURIComponent(p.id)}`} className={styles.cardLink}>
                <span className={styles.cardTitle}>
                  <Icon name="files" size={16} />
                  {p.name}
                </span>
                <span className={styles.chips}>
                  {p.devices.length === 0 && <span className={styles.muted}>{t("noDevices")}</span>}
                  {p.devices.slice(0, 4).map((d) => (
                    <Badge key={d.id} dot={kindColor(d.kind)} title={`${tk(d.kind)} · ${friendlyName(d.type)}`}>
                      <span className="mono">{d.id}</span>
                    </Badge>
                  ))}
                  {p.devices.length > 4 && <Badge>+{p.devices.length - 4}</Badge>}
                </span>
                <span className={styles.meta}>
                  <Icon name="clock" size={13} />
                  {t("updated", { date: new Date(p.updated).toLocaleString() })}
                </span>
              </Link>
              <Menu
                className={styles.cardMenu}
                label={t("actions", { name: p.name })}
                trigger={(props) => (
                  <button type="button" className={styles.moreButton} aria-label={t("actions", { name: p.name })} {...props}>
                    <Icon name="more" size={16} />
                  </button>
                )}
                entries={[
                  { kind: "item", id: "open", label: t("open"), icon: "code", href: `/ide?project=${encodeURIComponent(p.id)}` },
                  { kind: "item", id: "system", label: t("openSystem"), icon: "system", href: `/lab?project=${encodeURIComponent(p.id)}` },
                  { kind: "separator", id: "s1" },
                  { kind: "item", id: "rename", label: t("rename"), icon: "edit", onSelect: () => void rename(p) },
                  { kind: "item", id: "duplicate", label: t("duplicate"), icon: "copy", onSelect: () => void saveProject(duplicateProject(p)).then(refresh) },
                  { kind: "item", id: "export", label: t("export"), icon: "upload", onSelect: () => download(p.name, exportZip(p)) },
                  { kind: "separator", id: "s2" },
                  { kind: "item", id: "delete", label: t("delete"), icon: "trash", danger: true, onSelect: () => void remove(p) },
                ]}
              />
            </li>
          ))}
        </ul>
      </main>
      {wizard && targets && <Wizard targets={targets} onCreate={(p) => void create(p)} onCancel={() => setWizard(false)} />}
    </div>
  );
}

"use client";

// Start page (P-R1, P-R2, P-R5): recent projects, the new-project wizard with devices,
// import and export. Temporary layout; the final design comes from Figma.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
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
import styles from "./projects.module.css";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AccountMenu } from "@/components/auth/AccountMenu";

const KINDS: DeviceKind[] = ["mcu", "plc", "fpga", "robot", "host"];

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

const KIND_ICON: Record<DeviceKind, string> = { mcu: "⌗", plc: "▤", fpga: "▦", robot: "⚙", host: "▭" };

function Wizard({ targets, onCreate, onCancel }: {
  targets: TargetIndex;
  onCreate: (p: Project) => void;
  onCancel: () => void;
}) {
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
    const base = toIdent(item.kind === "mcu" ? item.type.split("_")[0] ?? "mcu" : item.kind);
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
    <div role="dialog" aria-modal="true" aria-labelledby="wizard-title" className={styles.dialog}>
      <div className={styles.dialogBody}>
        <div className={styles.dialogHead}>
          <h2 id="wizard-title" style={{ margin: 0 }}>{t("title")}</h2>
          <span className={`mono ${styles.muted}`}>{t("stepOf", { n: index + 1, total: STEPS.length })}</span>
        </div>
        <ol className={styles.steps}>
          {STEPS.map((s, i) => (
            <li key={s} data-state={i < index ? "done" : i === index ? "current" : "upcoming"} aria-current={i === index ? "step" : undefined}>
              <span>{i + 1}. {t(`steps.${s}`)}</span>
              <span className={styles.stepState}>
                {i < index ? `✓ ${t("completed")}` : i === index ? t("current") : t("upcoming")}
              </span>
            </li>
          ))}
        </ol>

        {step === "name" && (
          <label className={styles.field}>
            {t("name")}
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-invalid={tried && !!problem} />
          </label>
        )}

        {step === "template" && (
          <fieldset className={styles.field}>
            <legend>{t("template")}</legend>
            {(["blink", "system", "blank"] as const).map((id) => (
              <label key={id} className={styles.option} data-selected={template === id}>
                <input type="radio" name="template" checked={template === id} onChange={() => setTemplate(id)} />
                <span>
                  <strong>{t(`templates.${id}`)}</strong>
                  <span className={styles.muted}>{t(`templates.${id}Hint`)}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {step === "devices" && (
          <section aria-label={t("catalog")}>
            <p className={styles.muted}>{t("catalogHint", { count: devices.length })}</p>
            <div role="tablist" className={styles.kinds}>
              {KINDS.map((k) => (
                <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)} style={{ ["--kind" as string]: `var(--color-device-${k})` }}>
                  {KIND_ICON[k]} {tk(k)} ({devices.filter((d) => d.kind === k).length})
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
                        className={styles.boardCard}
                        data-selected={chosen > 0}
                        style={{ ["--kind" as string]: `var(--color-device-${i.kind})` }}
                        onClick={() => add(i)}
                        aria-label={t("addDevice", { type: i.type })}
                      >
                        <span className={styles.preview} aria-hidden="true">{KIND_ICON[i.kind]}</span>
                        <strong>{friendlyName(i.type)}</strong>
                        <span className={styles.cardFoot}>
                          <span className={styles.muted}>{KIND_ICON[i.kind]} {tk(i.kind)}</span>
                          {chosen > 0 && <span>✓ {t("selected", { count: chosen })}</span>}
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
                <li key={i}>
                  <input
                    aria-label={t("deviceName", { type: d.type })}
                    value={d.id}
                    onChange={(e) => rename(i, e.target.value)}
                    aria-invalid={duplicateIds.has(d.id)}
                  />
                  <span className={styles.muted}>
                    {KIND_ICON[d.kind]} {tk(d.kind)} · {friendlyName(d.type)}
                  </span>
                  <button onClick={() => setDevices(devices.filter((_, j) => j !== i))} aria-label={t("remove", { id: d.id })}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            {devices.length > 1 && <p className={styles.muted}>{t("systemNote")}</p>}
          </section>
        )}

        {tried && problem && <p role="alert">△ {problem}</p>}

        <div className={styles.wizardActions}>
          <button onClick={back}>{index === 0 ? t("cancel") : t("back")}</button>
          <button className={`${styles.primary} btn-primary`} onClick={next}>
            {step === "review" ? t("create") : t("next")}
          </button>
        </div>
      </div>
    </div>
  );
}
export function ProjectsHome() {
  const router = useRouter();
  const t = useTranslations("projects");
  const tk = useTranslations("projects.kinds");
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [targets, setTargets] = useState<TargetIndex | null>(null);
  const [wizard, setWizard] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <Link href="/" className={styles.crumb}>
            SYNAPSE Studio
          </Link>
          <h1>{t("title")}</h1>
          <p className={styles.muted}>{t("subtitle")}</p>
        </div>
        <div className={styles.actions}>
          <AccountMenu />
          <ThemeToggle />
          <label className={styles.button}>
            {t("import")}
            <input
              type="file"
              accept=".zip,application/zip"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFile(f);
                e.target.value = "";
              }}
            />
          </label>
          <button className={`${styles.primary} btn-primary`} onClick={() => setWizard(true)} disabled={!targets}>
            {t("new")}
          </button>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      {projects && projects.length === 0 && (
        <div className={styles.empty}>
          <p>{t("empty")}</p>
          <button className="btn-primary" onClick={() => setWizard(true)} disabled={!targets}>
            + {t("new")}
          </button>
        </div>
      )}
      <ul className={styles.grid}>
        {projects?.map((p) => (
          <li key={p.id} className={styles.card}>
            <Link href={`/ide?project=${encodeURIComponent(p.id)}`} className={styles.cardLink}>
              <strong>{p.name}</strong>
              <span className={styles.muted}>
                {p.devices.map((d) => `${d.id} (${tk(d.kind)})`).join(" · ") || t("noDevices")}
              </span>
              <span className={styles.muted}>{t("updated", { date: new Date(p.updated).toLocaleString() })}</span>
            </Link>
            <div className={styles.cardActions}>
              <button onClick={() => void rename(p)}>{t("rename")}</button>
              <button onClick={() => void saveProject(duplicateProject(p)).then(refresh)}>{t("duplicate")}</button>
              <button onClick={() => download(p.name, exportZip(p))}>{t("export")}</button>
              <button onClick={() => void remove(p)}>{t("delete")}</button>
            </div>
          </li>
        ))}
      </ul>
      {wizard && targets && <Wizard targets={targets} onCreate={(p) => void create(p)} onCancel={() => setWizard(false)} />}
    </main>
  );
}

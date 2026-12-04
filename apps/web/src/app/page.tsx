import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { ApiStatus } from "@/components/home/ApiStatus";
import { HeroVisual } from "@/components/home/HeroVisual";
import { Icon, type IconName } from "@/components/Icon";
import { ButtonLink, Logo } from "@/components/ui";
import styles from "@/components/home/home.module.css";

const REPO = "https://github.com/HCHAPS404/Synapse-Studio";

const KINDS: { id: "mcu" | "fpga" | "plc" | "robot" | "host"; icon: IconName }[] = [
  { id: "mcu", icon: "mcu" },
  { id: "fpga", icon: "fpga" },
  { id: "plc", icon: "plc" },
  { id: "robot", icon: "robot" },
  { id: "host", icon: "host" },
];

const STEPS: { id: "design" | "verify" | "simulate" | "deploy"; icon: IconName }[] = [
  { id: "design", icon: "code" },
  { id: "verify", icon: "shield" },
  { id: "simulate", icon: "cube" },
  { id: "deploy", icon: "build" },
];

const CAPABILITIES: { id: "types" | "safety" | "deterministic" | "pins" | "cells" | "modes"; icon: IconName }[] = [
  { id: "types", icon: "signal" },
  { id: "safety", icon: "shield" },
  { id: "deterministic", icon: "clock" },
  { id: "pins", icon: "pin" },
  { id: "cells", icon: "system" },
  { id: "modes", icon: "sliders" },
];

// As implemented by `neuron import` and `neuron emit` (Phase C).
const IMPORT = ["IEC 61131-3 ST", "SCL", "PLCopen XML", "SPEL+", "C", "Verilog"];
const EMIT = ["C99", "Verilog", "IEC 61131-3 ST", "SCL", "PLCopen XML", "SPEL+", "Python"];

export default async function Home() {
  const t = await getTranslations("home");
  const visual = {
    label: t("visual.label"),
    project: t("visual.project"),
    board: t("visual.board"),
    simulated: t("visual.simulated"),
    run: t("visual.run"),
    pins: t("visual.pins"),
    board3d: t("visual.board3d"),
    trace: t("visual.trace"),
    problems: t("visual.problems"),
    time: t("visual.time"),
  };
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <div className={styles.topInner}>
          <Logo />
          <nav aria-label={t("nav.label")} className={styles.nav}>
            <a href="#workflow">{t("nav.workflow")}</a>
            <a href="#capabilities">{t("nav.capabilities")}</a>
            <a href="#interop">{t("nav.interop")}</a>
            <a href="#targets">{t("nav.targets")}</a>
          </nav>
          <span className={styles.topActions}>
            <a href={REPO} className={styles.topLink} rel="noreferrer" target="_blank">
              {t("nav.source")}
              <Icon name="external" size={14} />
            </a>
            <ThemeToggle />
            <AccountMenu />
            <ButtonLink href="/lab" variant="primary" size="sm" iconRight="arrow">
              {t("nav.openLab")}
            </ButtonLink>
          </span>
        </div>
      </header>

      <main id="main">
        <section className={styles.hero}>
          <div className={styles.heroInner}>
            <div className={styles.heroText}>
              <span className={styles.badge}>
                <Icon name="code" size={13} />
                {t("badge")}
              </span>
              <h1 className={styles.title}>{t("title")}</h1>
              <p className={styles.lead}>{t("lead")}</p>
              <div className={styles.cta}>
                <ButtonLink href="/lab" variant="primary" size="lg" iconRight="arrow">
                  {t("cta.lab")}
                </ButtonLink>
                <ButtonLink href="/projects" variant="secondary" size="lg" icon="plus">
                  {t("cta.project")}
                </ButtonLink>
              </div>
              <ul className={styles.trust}>
                {(["account", "browser", "hardware"] as const).map((k) => (
                  <li key={k}>
                    <Icon name="check" size={14} />
                    {t(`trust.${k}`)}
                  </li>
                ))}
              </ul>
            </div>
            <HeroVisual labels={visual} />
          </div>
          <div className={styles.kinds}>
            <span className={styles.kindsLabel}>{t("kinds.label")}</span>
            <ul>
              {KINDS.map((k) => (
                <li key={k.id} style={{ ["--kind" as string]: `var(--color-device-${k.id})` }}>
                  <Icon name={k.icon} size={16} />
                  {t(`kinds.${k.id}`)}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="workflow" className={styles.section} aria-labelledby="workflow-title">
          <div className={styles.sectionHead}>
            <p className={styles.kicker}>{t("workflow.kicker")}</p>
            <h2 id="workflow-title">{t("workflow.title")}</h2>
            <p>{t("workflow.lead")}</p>
          </div>
          <ol className={styles.steps}>
            {STEPS.map((s, i) => (
              <li key={s.id} className={styles.step}>
                <span className={styles.stepHead}>
                  <span className={styles.stepIcon}>
                    <Icon name={s.icon} size={18} />
                  </span>
                  <span className={`mono ${styles.stepNum}`}>0{i + 1}</span>
                </span>
                <h3>{t(`workflow.${s.id}.title`)}</h3>
                <p>{t(`workflow.${s.id}.body`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="capabilities" className={styles.section} aria-labelledby="cap-title">
          <div className={styles.sectionHead}>
            <p className={styles.kicker}>{t("capabilities.kicker")}</p>
            <h2 id="cap-title">{t("capabilities.title")}</h2>
          </div>
          <ul className={styles.grid}>
            {CAPABILITIES.map((c) => (
              <li key={c.id} className={styles.tile}>
                <span className={styles.tileIcon}>
                  <Icon name={c.icon} size={18} />
                </span>
                <h3>{t(`capabilities.${c.id}.title`)}</h3>
                <p>{t(`capabilities.${c.id}.body`)}</p>
                <span className={`mono ${styles.tileDetail}`}>{t(`capabilities.${c.id}.detail`)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section id="interop" className={styles.section} aria-labelledby="interop-title">
          <div className={styles.interop}>
            <div className={styles.sectionHead}>
              <p className={styles.kicker}>{t("interop.kicker")}</p>
              <h2 id="interop-title">{t("interop.title")}</h2>
              <p>{t("interop.lead")}</p>
            </div>
            <div className={styles.flow}>
              <div className={styles.flowCol}>
                <h3>
                  <Icon name="download" size={16} />
                  {t("interop.import")}
                </h3>
                <ul>
                  {IMPORT.map((l) => (
                    <li key={l} className="mono">
                      {l}
                    </li>
                  ))}
                </ul>
              </div>
              <div className={styles.flowCore} aria-hidden="true">
                <Icon name="arrow" size={16} />
                <span className="mono">.neuron</span>
                <Icon name="arrow" size={16} />
              </div>
              <div className={styles.flowCol}>
                <h3>
                  <Icon name="upload" size={16} />
                  {t("interop.emit")}
                </h3>
                <ul>
                  {EMIT.map((l) => (
                    <li key={l} className="mono">
                      {l}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section id="targets" className={styles.section} aria-labelledby="targets-title">
          <div className={styles.sectionHead}>
            <p className={styles.kicker}>{t("targets.kicker")}</p>
            <h2 id="targets-title">{t("targets.title")}</h2>
          </div>
          <dl className={styles.targets}>
            {(["mcu", "fpga", "plc", "robot"] as const).map((k) => (
              <div key={k} style={{ ["--kind" as string]: `var(--color-device-${k})` }}>
                <dt>
                  <Icon name={k} size={16} />
                  {t(`targets.${k}.kind`)}
                </dt>
                <dd>{t(`targets.${k}.list`)}</dd>
              </div>
            ))}
          </dl>
          <p className={styles.note}>{t("targets.note")}</p>
        </section>

        <section className={styles.section} aria-labelledby="safety-title">
          <div className={styles.safety}>
            <span className={styles.safetyIcon}>
              <Icon name="shield" size={22} />
            </span>
            <div>
              <h2 id="safety-title">{t("safety.title")}</h2>
              <p>{t("safety.body")}</p>
            </div>
          </div>
        </section>

        <section className={styles.final} aria-labelledby="final-title">
          <h2 id="final-title">{t("final.title")}</h2>
          <p>{t("final.body")}</p>
          <div className={styles.cta}>
            <ButtonLink href="/lab" variant="primary" size="lg" iconRight="arrow">
              {t("cta.lab")}
            </ButtonLink>
            <ButtonLink href="/projects" variant="secondary" size="lg" icon="plus">
              {t("cta.project")}
            </ButtonLink>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <Logo />
            <p>{t("footer.tagline")}</p>
            <ApiStatus />
          </div>
          <nav aria-label={t("footer.product")}>
            <h2>{t("footer.product")}</h2>
            <Link href="/projects">{t("footer.projects")}</Link>
            <Link href="/ide">{t("footer.editor")}</Link>
            <Link href="/lab">{t("footer.lab")}</Link>
          </nav>
          <nav aria-label={t("footer.resources")}>
            <h2>{t("footer.resources")}</h2>
            <a href={REPO} rel="noreferrer" target="_blank">
              {t("footer.source")}
            </a>
            <a href={`${REPO}/tree/main/docs`} rel="noreferrer" target="_blank">
              {t("footer.docs")}
            </a>
            <a href={`${REPO}/blob/main/LICENSE`} rel="noreferrer" target="_blank">
              {t("footer.license")}
            </a>
          </nav>
        </div>
        <div className={styles.footerBottom}>
          <span>{t("footer.rights")}</span>
          <span>{t("footer.safety")}</span>
        </div>
      </footer>
    </div>
  );
}

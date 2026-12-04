import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { ApiStatus } from "@/components/home/ApiStatus";
import { Icon } from "@/components/Icon";
import styles from "@/components/home/home.module.css";

// The starting program of the IDE, shown as it is (formatter's canonical form).
const SAMPLE = `## Blink the on-board LED twice a second.
module blink for mcu on arduino_uno_r3
io led: gpio.output @ D13
task blink every 500 ms (prio 1):
  led.toggle()

safety:
  safe_state:
    led.write(false)`;

const KEYWORDS = /\b(module|for|mcu|on|io|task|every|ms|prio|safety|safe_state|false|true)\b/g;

/** Minimal highlighting for the static sample (comments, keywords, pins, numbers). */
function highlight(line: string, i: number) {
  if (line.startsWith("##")) {
    return (
      <span key={i} className={styles.tokComment}>
        {line}
      </span>
    );
  }
  const parts: (string | React.ReactElement)[] = [];
  let last = 0;
  const re = new RegExp(`${KEYWORDS.source}|(@ D\\d+)|(\\b\\d+\\b)`, "g");
  for (const m of line.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(line.slice(last, at));
    const cls = m[2] ? styles.tokPin : m[3] ? styles.tokNum : styles.tokKey;
    parts.push(
      <span key={at} className={cls}>
        {m[0]}
      </span>,
    );
    last = at + m[0].length;
  }
  parts.push(line.slice(last));
  return <span key={i}>{parts}</span>;
}

export default async function Home() {
  const t = await getTranslations("home");
  const features = ["write", "simulate", "build"] as const;
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link href="/" className={styles.brand}>
          <Image src="/icon.svg" alt="" width={22} height={22} priority />
          SYNAPSE Studio
        </Link>
        <nav aria-label={t("nav.label")} className={styles.nav}>
          <Link href="/projects">{t("nav.projects")}</Link>
          <Link href="/ide">{t("nav.ide")}</Link>
          <Link href="/lab">{t("nav.lab")}</Link>
        </nav>
        <span className={styles.topActions}>
          <AccountMenu />
          <ThemeToggle />
        </span>
      </header>

      <main>
        <section className={styles.hero}>
          <div>
            <p className={styles.kicker}>{t("kicker")}</p>
            <h1 className={styles.title}>{t("title")}</h1>
            <p className={styles.lead}>{t("lead")}</p>
            <div className={styles.cta}>
              <Link href="/lab" className={styles.primary}>
                {t("cta.lab")} <Icon name="arrow" size={16} />
              </Link>
              <Link href="/projects" className={styles.secondary}>
                {t("cta.project")}
              </Link>
            </div>
            <p className={styles.small}>{t("noAccount")}</p>
          </div>
          <figure className={styles.sample}>
            <figcaption>
              <span className="mono">main.neuron</span>
              <span>{t("sample.caption")}</span>
            </figcaption>
            <pre>
              <code>
                {SAMPLE.split("\n").map((line, i) => (
                  <span key={i} className={styles.line}>
                    <span className={styles.ln} aria-hidden="true">
                      {i + 1}
                    </span>
                    {highlight(line, i)}
                    {"\n"}
                  </span>
                ))}
              </code>
            </pre>
            <Link href="/ide" className={styles.sampleLink}>
              <Icon name="play" size={14} /> {t("sample.open")}
            </Link>
          </figure>
        </section>

        <section className={styles.features} aria-label={t("features.label")}>
          {features.map((f) => (
            <article key={f} className={styles.feature}>
              <h2>{t(`features.${f}.title`)}</h2>
              <p>{t(`features.${f}.body`)}</p>
              <p className={styles.detail}>{t(`features.${f}.detail`)}</p>
            </article>
          ))}
        </section>

        <section className={styles.targets} aria-label={t("targets.label")}>
          <h2>{t("targets.title")}</h2>
          <dl>
            {(["mcu", "fpga", "plc", "robot"] as const).map((k) => (
              <div key={k}>
                <dt>{t(`targets.${k}.kind`)}</dt>
                <dd>{t(`targets.${k}.list`)}</dd>
              </div>
            ))}
          </dl>
          <p className={styles.small}>{t("targets.note")}</p>
        </section>
      </main>

      <footer className={styles.footer}>
        <ApiStatus />
        <span>{t("footer.safety")}</span>
        <span>
          Apache-2.0 ·{" "}
          <a href="https://github.com/HCHAPS404/Synapse-Studio" rel="noreferrer">
            GitHub
          </a>
        </span>
      </footer>
    </div>
  );
}

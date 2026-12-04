import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/components/Icon";
import { ButtonLink, Logo } from "@/components/ui";
import styles from "@/components/home/notFound.module.css";

export const metadata: Metadata = { title: "Page not found · SYNAPSE Studio" };

// DS-R10: unknown URLs get the same look and a way back to every section.
export default async function NotFound() {
  const t = await getTranslations("notFound");
  return (
    <main className={styles.page}>
      <Logo />
      <div className={styles.body}>
        <span className={`mono ${styles.code}`}>404</span>
        <h1>{t("title")}</h1>
        <p>{t("body")}</p>
        <div className={styles.actions}>
          <ButtonLink href="/" variant="primary" icon="home">
            {t("home")}
          </ButtonLink>
          <ButtonLink href="/projects" icon="grid">
            {t("projects")}
          </ButtonLink>
          <ButtonLink href="/lab" icon="cube">
            {t("lab")}
          </ButtonLink>
        </div>
      </div>
      <p className={styles.foot}>
        <Icon name="info" size={14} />
        {t("hint")}
      </p>
    </main>
  );
}

"use client";

// `/lab` without a project: opens the blank workspace (lab-bench B-R8 v2) and moves the
// URL to it, so the bench and the diagram are two views of the same project.
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AppHeader } from "@/components/shell/AppHeader";
import { Alert, ButtonLink } from "@/components/ui";
import { openLabSpace } from "@/lib/labSpace";
import { loadTargets } from "@/lib/targets";
import styles from "./bench/bench.module.css";

export function LabSpace() {
  const t = useTranslations("bench");
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    loadTargets()
      .then((targets) => openLabSpace(t("workspaceName"), targets))
      .then((p) => alive && router.replace(`/lab?project=${encodeURIComponent(p.id)}`))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [router, t]);

  return (
    <div className={styles.frame}>
      <AppHeader current="lab" crumbs={[{ label: t("workspaceName") }]} />
      <div className={styles.center}>
        {failed ? (
          <>
            <Alert tone="error">{t("workspaceFailed")}</Alert>
            <ButtonLink href="/projects" icon="chevronLeft">
              {t("toProjects")}
            </ButtonLink>
          </>
        ) : (
          <p>{t("openingWorkspace")}</p>
        )}
      </div>
    </div>
  );
}

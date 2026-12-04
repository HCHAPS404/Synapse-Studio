"use client";

// The detail level switch (Simple / Technical), the same control on every page (DS-R9).
// Simple is the default (P-R10): chip data, raw traces and hashes appear in Technical.
import { useTranslations } from "next-intl";
import { Segmented } from "@/components/ui";
import { setDetails, useDetails } from "@/lib/details";

export function DetailsToggle({ className }: { className?: string }) {
  const t = useTranslations("shell.mode");
  const on = useDetails();
  return (
    <Segmented
      className={className}
      label={t("label")}
      value={on ? "technical" : "simple"}
      onChange={(v) => setDetails(v === "technical")}
      options={[
        { value: "simple", label: t("simple") },
        { value: "technical", label: t("technical") },
      ]}
    />
  );
}

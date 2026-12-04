"use client";

// The "Show technical details" switch, usable in any toolbar or status bar.
import { useTranslations } from "next-intl";
import { setDetails, useDetails } from "@/lib/details";

export function DetailsToggle({ className }: { className?: string }) {
  const t = useTranslations("details");
  const on = useDetails();
  return (
    <label className={className} style={{ display: "inline-flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
      <input type="checkbox" checked={on} onChange={(e) => setDetails(e.target.checked)} />
      {t("show")}
    </label>
  );
}

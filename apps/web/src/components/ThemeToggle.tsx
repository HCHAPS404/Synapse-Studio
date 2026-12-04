"use client";

// Dark (default) / light theme switch as an icon button with a tooltip.
import { useTranslations } from "next-intl";
import { IconButton } from "@/components/ui";
import { toggleTheme, useTheme } from "@/lib/theme";

export function ThemeToggle({ className }: { className?: string }) {
  const t = useTranslations("shell.theme");
  const theme = useTheme();
  return (
    <IconButton
      className={className}
      icon={theme === "dark" ? "sun" : "moon"}
      label={theme === "dark" ? t("toLight") : t("toDark")}
      onClick={toggleTheme}
    />
  );
}

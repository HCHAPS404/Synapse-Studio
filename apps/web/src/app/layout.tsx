import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter, Roboto_Mono } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import "@/styles/globals.css";
import { RegisterSW } from "@/components/RegisterSW";
import { CommandPalette } from "@/components/shell/CommandPalette";

// Self-hosted at build time (no request to Google at run time; works offline).
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const mono = Roboto_Mono({ subsets: ["latin"], variable: "--font-roboto-mono", display: "swap" });

export const metadata: Metadata = {
  title: "SYNAPSE Studio",
  description: "Design once. Simulate in 3D. Compile to any machine.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
};

// Applies the saved theme before the first paint, so light mode never flashes dark.
const THEME_SCRIPT = `try{var t=localStorage.getItem("synapse.theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} data-theme="dark" className={`${inter.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <NextIntlClientProvider>
          {children}
          <CommandPalette />
        </NextIntlClientProvider>
        <RegisterSW />
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { WorkbenchFromQuery } from "@/components/ide/WorkbenchFromQuery";

export const metadata: Metadata = {
  title: "IDE · SYNAPSE Studio",
  description: "Microcontroller workbench: projects, boards, code and the pinout of each board. No login, no hardware.",
};

export default function IdePage() {
  return (
    <Suspense>
      <WorkbenchFromQuery />
    </Suspense>
  );
}

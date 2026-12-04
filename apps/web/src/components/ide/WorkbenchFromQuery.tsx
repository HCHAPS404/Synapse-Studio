"use client";

// Reads `?project=<id>` on the client, so /ide stays a static page (offline PWA).
import { useSearchParams } from "next/navigation";
import { Workbench } from "./Workbench";

export function WorkbenchFromQuery() {
  const id = useSearchParams().get("project");
  return <Workbench key={id ?? "scratch"} projectId={id} />;
}

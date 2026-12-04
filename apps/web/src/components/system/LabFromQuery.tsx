"use client";

// /lab: with `?project=<id>` the project's system diagram, otherwise the demo scenes.
import { useSearchParams } from "next/navigation";
import { LabWithScenes, type SceneChoice } from "@/components/lab/VirtualLab";
import { SystemDiagram } from "./SystemDiagram";

export function LabFromQuery({ scenes }: { scenes: SceneChoice[] }) {
  const id = useSearchParams().get("project");
  return id ? <SystemDiagram key={id} projectId={id} /> : <LabWithScenes scenes={scenes} />;
}

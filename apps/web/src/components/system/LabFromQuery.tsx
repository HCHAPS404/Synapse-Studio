"use client";

// /lab: with `?project=<id>` the project's 3D bench (lab-bench B-R1), or its system
// diagram with `&view=diagram`; without a project, the demo scenes.
import { useSearchParams } from "next/navigation";
import { LabWithScenes, type SceneChoice } from "@/components/lab/VirtualLab";
import { BenchView } from "@/components/lab/bench/BenchView";
import { SystemDiagram } from "./SystemDiagram";

export function LabFromQuery({ scenes }: { scenes: SceneChoice[] }) {
  const params = useSearchParams();
  const id = params.get("project");
  if (!id) return <LabWithScenes scenes={scenes} />;
  return params.get("view") === "diagram" ? <SystemDiagram key={id} projectId={id} /> : <BenchView key={id} projectId={id} />;
}

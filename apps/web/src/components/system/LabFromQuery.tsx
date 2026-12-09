"use client";

// /lab: the blank workspace (lab-bench B-R8 v2). With `?project=<id>` it is that project's
// 3D bench (B-R1), or its system diagram with `&view=diagram`; `?demo=1` shows the demo
// scenes. Without either, the workspace this browser keeps is opened.
import { useSearchParams } from "next/navigation";
import { LabWithScenes, type SceneChoice } from "@/components/lab/VirtualLab";
import { LabSpace } from "@/components/lab/LabSpace";
import { BenchView } from "@/components/lab/bench/BenchView";
import { SystemDiagram } from "./SystemDiagram";

export function LabFromQuery({ scenes }: { scenes: SceneChoice[] }) {
  const params = useSearchParams();
  const id = params.get("project");
  if (!id) return params.get("demo") ? <LabWithScenes scenes={scenes} /> : <LabSpace />;
  return params.get("view") === "diagram" ? <SystemDiagram key={id} projectId={id} /> : <BenchView key={id} projectId={id} />;
}

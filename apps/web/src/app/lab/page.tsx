import type { Metadata } from "next";
import { Suspense } from "react";
import type { SceneChoice } from "@/components/lab/VirtualLab";
import { LabFromQuery } from "@/components/system/LabFromQuery";

const SCENES: SceneChoice[] = [
  { file: "/scenes/bottling.scene.json", label: "Bottling cell (route A)", camera: [0.6, 0.55, 0.9] },
  { file: "/scenes/blink.scene.json", label: "Blink", camera: [0.15, 0.12, 0.18] },
];

export const metadata: Metadata = {
  title: "Virtual lab · SYNAPSE Studio",
  description: "Connect your devices and run them in your browser. No login, no hardware.",
};

export default function LabPage() {
  return (
    <Suspense>
      <LabFromQuery scenes={SCENES} />
    </Suspense>
  );
}

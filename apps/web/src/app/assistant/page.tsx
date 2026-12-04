import type { Metadata } from "next";
import { Suspense } from "react";
import { AssistantFromQuery } from "@/components/assistant/AssistantPage";

export const metadata: Metadata = {
  title: "Assistant · SYNAPSE Studio",
  description: "Ask for Neuron code in plain words. Every proposal is checked by the compiler before you accept it.",
};

export default function AssistantRoute() {
  return (
    <Suspense>
      <AssistantFromQuery />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { ProjectsHome } from "@/components/projects/ProjectsHome";

export const metadata: Metadata = {
  title: "Projects · SYNAPSE Studio",
  description: "Your projects: one or more devices, folders, and the system that connects them.",
};

export default function ProjectsPage() {
  return <ProjectsHome />;
}

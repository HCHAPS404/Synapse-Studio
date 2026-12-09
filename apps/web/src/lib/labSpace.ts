// The lab workspace (spec lab-bench B-R8 v2): `/lab` opens one empty project that this
// browser keeps and reopens, so the user lands on a blank bench with nothing to set up.
import { createProject, getProject, saveProject, type Project } from "@/lib/projects";
import type { TargetIndex } from "@/lib/targets";

export const LAB_SPACE_KEY = "synapse.lab.space";

function stored(): string | null {
  try {
    return window.localStorage.getItem(LAB_SPACE_KEY);
  } catch {
    return null;
  }
}

function remember(id: string): void {
  try {
    window.localStorage.setItem(LAB_SPACE_KEY, id);
  } catch {
    // Storage blocked: the workspace lasts until the page closes.
  }
}

/** A new empty workspace; it becomes the one `/lab` opens. */
export async function newLabSpace(name: string, targets: TargetIndex): Promise<Project> {
  const p = createProject(name, "system", [], targets);
  await saveProject(p);
  remember(p.id);
  return p;
}

/** The workspace this browser keeps, or a new empty one when there is none (or it was deleted). */
export async function openLabSpace(name: string, targets: TargetIndex): Promise<Project> {
  const id = stored();
  const existing = id ? await getProject(id) : undefined;
  return existing ?? newLabSpace(name, targets);
}

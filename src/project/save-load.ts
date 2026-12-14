// Saving and loading project.json through a ProjectStorage.

import * as z from 'zod';
import { migrateProject } from './migrate';
import { PROJECT_FILE, projectSchema, type Project, type ProjectInput } from './schema';
import type { ProjectStorage } from './storage';

export type LoadResult = { ok: true; project: Project; migratedFrom: number } | { ok: false; error: string };

/** Validates (normalising paths) and serialises. Stable: same project, same text. */
export function serialiseProject(project: ProjectInput): string {
  const parsed = projectSchema.safeParse(project);
  if (!parsed.success) throw new Error(`Project is not valid:\n${z.prettifyError(parsed.error)}`);
  return `${JSON.stringify(parsed.data, null, 2)}\n`;
}

export function parseProjectText(text: string): LoadResult {
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    return { ok: false, error: `project.json is not valid JSON: ${String(error)}` };
  }
  const migrated = migrateProject(json);
  if (!migrated.ok) return migrated;
  const parsed = projectSchema.safeParse(migrated.data);
  if (!parsed.success) return { ok: false, error: `project.json is not valid:\n${z.prettifyError(parsed.error)}` };
  return { ok: true, project: parsed.data, migratedFrom: migrated.from };
}

/**
 * Writes project.json. `now` sets updatedAt (and createdAt the first time); it
 * is a parameter so saving stays testable.
 */
export async function saveProject(storage: ProjectStorage, project: ProjectInput, now: Date): Promise<Project> {
  const stamp = now.toISOString();
  const text = serialiseProject({ ...project, createdAt: project.createdAt ?? stamp, updatedAt: stamp });
  await storage.writeText(PROJECT_FILE, text);
  const back = parseProjectText(text);
  if (!back.ok) throw new Error(back.error);
  return back.project;
}

export async function loadProject(storage: ProjectStorage): Promise<LoadResult> {
  if (!(await storage.exists(PROJECT_FILE))) return { ok: false, error: 'This folder has no project.json.' };
  return parseProjectText(await storage.readText(PROJECT_FILE));
}

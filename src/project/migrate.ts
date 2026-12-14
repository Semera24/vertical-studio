// Upgrades older project.json files to the current version, one step at a time.
// There is only version 1 so far; the table shows where a step 1 -> 2 goes.

import { PROJECT_VERSION } from './schema';

type Step = (old: Record<string, unknown>) => Record<string, unknown>;

/** MIGRATIONS[n] turns a version-n object into a version-(n+1) object. */
export const MIGRATIONS: Readonly<Record<number, Step>> = {
  // 1: (p) => ({ ...p, version: 2, /* new fields */ }),
};

export type MigrateResult = { ok: true; data: Record<string, unknown>; from: number } | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function migrateProject(json: unknown, current = PROJECT_VERSION, steps: Readonly<Record<number, Step>> = MIGRATIONS): MigrateResult {
  if (!isRecord(json)) return { ok: false, error: 'project.json does not contain an object.' };
  const version = json['version'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: 'project.json has no valid "version" number.' };
  }
  if (version > current) {
    return { ok: false, error: `This project was saved by a newer version of the app (project version ${version}; this app reads up to ${current}). Update the app to open it.` };
  }
  let data = json;
  for (let v = version; v < current; v++) {
    const step = steps[v];
    if (!step) return { ok: false, error: `No upgrade from project version ${v} to ${v + 1}.` };
    data = step(data);
  }
  return { ok: true, data, from: version };
}

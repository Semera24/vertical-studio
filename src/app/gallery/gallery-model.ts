// Template gallery logic (pure): use-case filter and the 3-second preview loop.

import type { Manifest } from '../../templates/manifest';
import { emptyInputs, type TemplateInputs } from '../../templates/types';

/** Use cases from the requirements ("Pick a template"), each matched by manifest tags. */
export const USE_CASES = [
  { id: 'restaurant', label: 'Restaurant and cafe', tags: ['restaurant', 'cafe', 'food'] },
  { id: 'clinic', label: 'Clinic', tags: ['clinic', 'health'] },
  { id: 'school', label: 'School', tags: ['school', 'education'] },
  { id: 'real-estate', label: 'Real estate', tags: ['real-estate', 'property'] },
  { id: 'event-recap', label: 'Event recap', tags: ['event', 'recap', 'wedding', 'graduation'] },
  { id: 'craft-product', label: 'Craft and product', tags: ['product', 'craft'] },
] as const;

export type UseCaseId = (typeof USE_CASES)[number]['id'];

export function isUseCaseId(v: string): v is UseCaseId {
  return USE_CASES.some((u) => u.id === v);
}

export function matchesUseCase(manifest: Manifest, useCase: UseCaseId | 'all'): boolean {
  if (useCase === 'all') return true;
  const wanted = USE_CASES.find((u) => u.id === useCase)?.tags ?? [];
  return manifest.tags.some((t) => wanted.some((w) => w === t));
}

/** Templates for a use case, sorted by name. */
export function filterTemplates<T extends { manifest: Manifest }>(entries: Iterable<T>, useCase: UseCaseId | 'all'): T[] {
  return [...entries].filter((e) => matchesUseCase(e.manifest, useCase)).sort((a, b) => a.manifest.name.localeCompare(b.manifest.name));
}

/** How many templates each use case has (the filter buttons show it). */
export function useCaseCounts(manifests: readonly Manifest[]): Map<UseCaseId | 'all', number> {
  const out = new Map<UseCaseId | 'all', number>([['all', manifests.length]]);
  for (const u of USE_CASES) out.set(u.id, manifests.filter((m) => matchesUseCase(m, u.id)).length);
  return out;
}

export const PREVIEW_LENGTH_S = 3;

/**
 * The template time shown at `elapsedS` of a looping 3-second preview. The
 * window starts at `startS` (default 0) and is clamped inside the video.
 */
export function previewTime(manifest: Manifest, elapsedS: number, startS = 0): number {
  const fps = manifest.format.fps;
  const last = Math.max(0, Math.round(manifest.format.duration * fps) - 1) / fps;
  const start = Math.min(Math.max(0, startS), Math.max(0, last - PREVIEW_LENGTH_S));
  const within = ((elapsedS % PREVIEW_LENGTH_S) + PREVIEW_LENGTH_S) % PREVIEW_LENGTH_S;
  return Math.min(last, Math.round((start + within) * fps) / fps);
}

/** Inputs for a gallery preview: every slot empty, the manifest's example texts, and an optional brand theme. */
export function previewInputs(manifest: Manifest, theme?: TemplateInputs['theme']): TemplateInputs {
  const inputs = emptyInputs(manifest);
  for (const slot of manifest.slots) if (slot.type === 'text' && slot.example) inputs.text[slot.key] = slot.example;
  if (theme) inputs.theme = theme;
  return inputs;
}

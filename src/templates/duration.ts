// Video length of a template for a given number of filled media slots. Most
// templates have a fixed length; a template with `format.variable` (for
// example event-recap-01) grows with its clips, clamped to [minDuration, duration].
// Shared by the scene, the editor and the export so all three agree.

import type { Manifest } from './manifest';

export function effectiveDurationS(manifest: Manifest, filledMedia: number): number {
  const v = manifest.format.variable;
  if (!v) return manifest.format.duration;
  const raw = v.fixedS + Math.max(0, filledMedia) * v.perClipS;
  const clamped = Math.min(manifest.format.duration, Math.max(v.minDuration, raw));
  // Whole frames only.
  return Math.round(clamped * manifest.format.fps) / manifest.format.fps;
}

/** Filled media slots of a project-like slot map (image slots such as the logo do not count). */
export function filledMediaCount(manifest: Manifest, isFilled: (slotKey: string) => boolean): number {
  return manifest.slots.filter((s) => s.type === 'media' && isFilled(s.key)).length;
}

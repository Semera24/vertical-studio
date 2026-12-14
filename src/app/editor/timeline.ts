// Slot-to-timeline mapping for the editor's bottom strip. Pure.
//
// Rule (requirements, "clips fill the template slots in order"): the media
// slots of a template form one ordered list. The operator's clips fill them
// from the first slot on, with no gaps: removing a clip moves the later ones
// up, moving a clip reorders the list. Image slots (such as the logo) and text
// slots are not on the strip; they are set in the slot panel.

import type { MediaSlot, Manifest } from '../../templates/manifest';
import { mediaSlots } from '../../templates/manifest';
import type { Project, SlotValue } from '../../project/schema';
import type { ClipWindow } from '../../templates/types';
import { clampTrim, type Trim } from '../../media/trim';

export type ClipValue = Extract<SlotValue, { kind: 'media' }>;

export interface StripEntry {
  index: number;
  slot: MediaSlot;
  /** null for an empty slot. */
  clip: ClipValue | null;
  /** Where the slot plays in the video, from the template; null when empty. */
  window: { startS: number; endS: number } | null;
}

export type EditResult = { ok: true; project: Project } | { ok: false; error: string };

/** The filled clip slots, in order (the strip). */
export function clipList(project: Project, manifest: Manifest): ClipValue[] {
  const out: ClipValue[] = [];
  for (const slot of mediaSlots(manifest)) {
    const v = project.slots[slot.key];
    if (v?.kind === 'media') out.push(v);
  }
  return out;
}

/** Writes an ordered clip list back into the media slots, first slot first. */
export function writeClipList(project: Project, manifest: Manifest, clips: readonly ClipValue[]): EditResult {
  const slots = mediaSlots(manifest);
  if (clips.length > slots.length) return { ok: false, error: `This template has ${slots.length} clip slots; remove a clip first.` };
  const next: Project['slots'] = { ...project.slots };
  slots.forEach((slot, i) => {
    const clip = clips[i];
    if (clip) next[slot.key] = clip;
    else delete next[slot.key];
  });
  return { ok: true, project: { ...project, slots: next } };
}

/** Puts a clip into the first empty clip slot. */
export function appendClip(project: Project, manifest: Manifest, mediaId: string): EditResult {
  return writeClipList(project, manifest, [...clipList(project, manifest), { kind: 'media', mediaId }]);
}

export function removeClip(project: Project, manifest: Manifest, index: number): EditResult {
  const list = clipList(project, manifest);
  if (index < 0 || index >= list.length) return { ok: false, error: 'There is no clip there.' };
  return writeClipList(project, manifest, list.filter((_, i) => i !== index));
}

/** Moves the clip at `from` to position `to` (the others shift). Out-of-range targets are clamped. */
export function moveClip(project: Project, manifest: Manifest, from: number, to: number): EditResult {
  const list = clipList(project, manifest);
  if (from < 0 || from >= list.length) return { ok: false, error: 'There is no clip there.' };
  const target = Math.max(0, Math.min(list.length - 1, to));
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (!item) return { ok: false, error: 'There is no clip there.' };
  next.splice(target, 0, item);
  return writeClipList(project, manifest, next);
}

/**
 * Sets the in and out points of a video clip, made valid for the clip length
 * and the slot's maxDuration (the point the operator did not move stays put
 * where it can). Stored as trimStartS/trimEndS in the project.
 */
export function trimClip(project: Project, manifest: Manifest, index: number, trim: Trim, durationS: number, edited: 'in' | 'out' = 'in'): EditResult {
  const list = clipList(project, manifest);
  const clip = list[index];
  const slot = mediaSlots(manifest)[index];
  if (!clip || !slot) return { ok: false, error: 'There is no clip there.' };
  const valid = clampTrim(trim, { durationS, maxLengthS: slot.maxDuration }, edited);
  const next = [...list];
  next[index] = { ...clip, trimStartS: valid.inS, trimEndS: valid.outS };
  return writeClipList(project, manifest, next);
}

/** The trim shown for a clip: stored values, or the default (start, up to maxDuration). */
export function clipTrim(clip: ClipValue, slot: MediaSlot, durationS: number): Trim {
  const inS = clip.trimStartS ?? 0;
  const outS = clip.trimEndS ?? Math.min(durationS, inS + (slot.maxDuration ?? durationS));
  return clampTrim({ inS, outS }, { durationS, maxLengthS: slot.maxDuration }, 'in');
}

/**
 * Entries for the strip: every media slot in order, filled or empty, with
 * the time window the template gives it. Without template windows, filled
 * slots share `clipsEndS` equally.
 */
export function stripEntries(project: Project, manifest: Manifest, windows: readonly ClipWindow[] | null, clipsEndS = manifest.format.duration): StripEntry[] {
  const slots = mediaSlots(manifest);
  const filled = slots.filter((s) => project.slots[s.key]?.kind === 'media').length;
  const share = filled > 0 ? clipsEndS / filled : 0;
  let n = 0;
  return slots.map((slot, index) => {
    const v = project.slots[slot.key];
    const clip = v?.kind === 'media' ? v : null;
    let window: StripEntry['window'] = null;
    if (clip) {
      const w = windows?.find((x) => x.slotKey === slot.key);
      window = w ? { startS: w.startS, endS: w.endS } : { startS: n * share, endS: (n + 1) * share };
      n++;
    }
    return { index, slot, clip, window };
  });
}

/** Removes a media item from every slot (clips compact; the logo slot is cleared). */
export function removeMediaEverywhere(project: Project, manifest: Manifest, mediaId: string): Project {
  const kept = clipList(project, manifest).filter((c) => c.mediaId !== mediaId);
  const written = writeClipList(project, manifest, kept);
  const base = written.ok ? written.project : project;
  const slots: Project['slots'] = {};
  for (const [key, value] of Object.entries(base.slots)) {
    if (value.kind === 'media' && value.mediaId === mediaId) continue;
    slots[key] = value;
  }
  const brand = base.brand?.logoMediaId === mediaId ? { ...base.brand, logoMediaId: undefined } : base.brand;
  const out: Project = { ...base, slots, media: base.media.filter((m) => m.id !== mediaId) };
  if (brand) {
    const { logoMediaId, ...rest } = brand;
    out.brand = logoMediaId === undefined ? rest : brand;
  }
  return out;
}

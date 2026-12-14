// Project + template + original files -> what the export worker needs. Pure.

import { effectiveDurationS } from '../templates/duration';
import type { CameraMoveId } from '../motion/camera';
import type { Focus } from '../engine/fit';
import type { Manifest } from '../templates/manifest';
import type { Project } from '../project/schema';
import type { ExportMediaInput, ExportSpec } from './job';

export const EXPORT_BITRATE = 8_000_000;
/** Two seconds per chunk at 30 fps: a failure loses at most this much work. */
export const CHUNK_FRAMES = 60;

export type SpecResult = { ok: true; spec: ExportSpec } | { ok: false; error: string };

export interface FileLookup {
  /** The original file for a media id, or undefined if it is missing. */
  (mediaId: string): Blob | undefined;
}

export interface SpecOptions {
  /** Shorter export than the template's length (tests and benchmarks). */
  durationS?: number;
}

/**
 * Builds the export spec. Empty slots stay empty (the template handles them).
 * The brand kit fills the theme colours and font, and an empty image slot
 * named "logo" gets the brand logo. A slot whose file is missing is an error
 * that names the file, never a silent gap.
 */
export function buildExportSpec(project: Project, manifest: Manifest, files: FileLookup, options: SpecOptions = {}): SpecResult {
  const media: ExportMediaInput[] = [];
  const text: Record<string, string> = {};
  const focus: Record<string, Focus> = {};
  const camera: Record<string, CameraMoveId> = {};
  const missing: string[] = [];
  const byId = new Map(project.media.map((m) => [m.id, m]));

  for (const slot of manifest.slots) {
    const value = project.slots[slot.key];
    if (slot.type === 'text') {
      if (value?.kind === 'text' && value.value.trim() !== '') text[slot.key] = value.value;
      continue;
    }
    let mediaId = value?.kind === 'media' ? value.mediaId : undefined;
    if (!mediaId && slot.type === 'image' && slot.key === 'logo') mediaId = project.brand?.logoMediaId;
    if (!mediaId) continue;
    const item = byId.get(mediaId);
    const file = files(mediaId);
    if (!item || !file) {
      missing.push(item?.originalName ?? item?.path ?? mediaId);
      continue;
    }
    const kind = item.kind === 'video' ? 'video' : 'image';
    if (slot.type === 'media' && !slot.accepts.includes(kind)) return { ok: false, error: `Slot "${slot.label ?? slot.key}" does not take a ${kind}.` };
    if (item.kind === 'audio') return { ok: false, error: `Slot "${slot.label ?? slot.key}" has a sound file; it needs a picture or a clip.` };
    const input: ExportMediaInput = { slotKey: slot.key, kind, file, name: item.originalName ?? item.path, trimStartS: value?.kind === 'media' ? (value.trimStartS ?? 0) : 0 };
    if (value?.kind === 'media' && value.trimEndS !== undefined) input.trimEndS = value.trimEndS;
    media.push(input);
    if (value?.kind === 'media' && value.focus) focus[slot.key] = value.focus;
    if (value?.kind === 'media' && value.camera) camera[slot.key] = value.camera;
  }
  if (missing.length > 0) return { ok: false, error: `These files are missing, so the video cannot be exported: ${missing.join(', ')}.` };

  const theme = project.brand
    ? { primary: project.brand.primary, secondary: project.brand.secondary ?? manifest.theme.secondary, font: project.brand.font }
    : manifest.theme;
  return {
    ok: true,
    spec: {
      templateId: manifest.id,
      text,
      focus,
      theme: theme.secondary === undefined ? { primary: theme.primary, font: theme.font } : theme,
      transition: project.transition ?? manifest.transition,
      ...(Object.keys(camera).length > 0 ? { camera } : {}),
      ...(project.watermark ? { watermark: true } : {}),
      media,
      durationS: Math.min(effectiveDurationS(manifest, media.filter((x) => manifest.slots.some((s) => s.type === 'media' && s.key === x.slotKey)).length), options.durationS ?? manifest.format.duration),
      fps: manifest.format.fps,
      bitrate: EXPORT_BITRATE,
      chunkFrames: CHUNK_FRAMES,
    },
  };
}

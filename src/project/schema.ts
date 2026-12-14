// project.json: everything about one client video, stored in one folder that
// can be copied between the Mac and the PC (F1). Media paths are relative to
// the project folder and always use "/".

import * as z from 'zod';
import { trackSchema } from '../captions/model';
import { mixPlanSchema } from '../media/mix-plan';
import { CAMERA_IDS } from '../motion/camera';
import { TRANSITION_IDS } from '../motion/transitions';
import { normaliseRelativePath } from './paths';

export const PROJECT_VERSION = 1;
export const PROJECT_FILE = 'project.json';

const relativePath = z.string().transform((value, ctx) => {
  const r = normaliseRelativePath(value);
  if (!r.ok) {
    ctx.addIssue({ code: 'custom', message: r.error });
    return z.NEVER;
  }
  return r.path;
});

const hexColour = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'colours are #rrggbb');

export const mediaItemSchema = z.strictObject({
  id: z.string().min(1),
  /** Relative to the project folder, e.g. "media/clip-01.mp4". */
  path: relativePath,
  kind: z.enum(['video', 'image', 'audio']),
  /** File name as the operator chose it, for display only. */
  originalName: z.string().optional(),
  durationS: z.number().positive().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

const focusSchema = z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });

export const slotValueSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('media'),
    mediaId: z.string().min(1),
    focus: focusSchema.optional(),
    /** Seconds skipped at the start of a video clip. */
    trimStartS: z.number().min(0).optional(),
    /** Where the used part of a video clip ends, in seconds from the file start (Q18). */
    trimEndS: z.number().positive().optional(),
    /** Ken Burns move for a photo (Q21). */
    camera: z.enum(CAMERA_IDS).optional(),
  }),
  z.strictObject({ kind: z.literal('text'), value: z.string() }),
]);

export const brandKitSchema = z.strictObject({
  name: z.string().min(1),
  primary: hexColour,
  secondary: hexColour.optional(),
  font: z.string().min(1),
  logoMediaId: z.string().min(1).optional(),
  phone: z.string().optional(),
  /** Address line from the brand kit (Q20). */
  address: z.string().optional(),
  /** Id of the saved brand kit this came from (Q20), so its logo can be found again. */
  kitId: z.string().optional(),
});

export const projectSchema = z
  .strictObject({
    version: z.literal(PROJECT_VERSION),
    name: z.string().trim().min(1),
    templateId: z.string().min(1),
    /** ISO times, set by the app when saving. */
    createdAt: z.iso.datetime().optional(),
    updatedAt: z.iso.datetime().optional(),
    brand: brandKitSchema.optional(),
    media: z.array(mediaItemSchema).default([]),
    /** Template slot values by slot key. Missing = empty slot. */
    slots: z.record(z.string(), slotValueSchema).default({}),
    transition: z.strictObject({ id: z.enum(TRANSITION_IDS), duration: z.number().min(0.2).max(0.6) }).optional(),
    captions: trackSchema.optional(),
    mix: mixPlanSchema.optional(),
    /** Draw the "sample" watermark on preview and export (showcase videos, F16). */
    watermark: z.boolean().optional(),
  })
  .superRefine((p, ctx) => {
    const ids = new Set<string>();
    p.media.forEach((m, i) => {
      if (ids.has(m.id)) ctx.addIssue({ code: 'custom', message: `duplicate media id "${m.id}"`, path: ['media', i, 'id'] });
      ids.add(m.id);
    });
    for (const [key, value] of Object.entries(p.slots)) {
      if (value.kind === 'media' && !ids.has(value.mediaId)) {
        ctx.addIssue({ code: 'custom', message: `slot "${key}" uses unknown media "${value.mediaId}"`, path: ['slots', key, 'mediaId'] });
      }
    }
    if (p.brand?.logoMediaId && !ids.has(p.brand.logoMediaId)) {
      ctx.addIssue({ code: 'custom', message: `brand logo uses unknown media "${p.brand.logoMediaId}"`, path: ['brand', 'logoMediaId'] });
    }
    p.mix?.tracks.forEach((t, i) => {
      if (t.source.kind !== 'file') return;
      const r = normaliseRelativePath(t.source.path);
      if (!r.ok) ctx.addIssue({ code: 'custom', message: r.error, path: ['mix', 'tracks', i, 'source', 'path'] });
    });
  });

/** The project as stored (input) and as used (after defaults and path normalising). */
export type ProjectInput = z.input<typeof projectSchema>;
export type Project = z.infer<typeof projectSchema>;
export type MediaItem = z.infer<typeof mediaItemSchema>;
export type SlotValue = z.infer<typeof slotValueSchema>;
export type BrandKit = z.infer<typeof brandKitSchema>;

export function newProject(name: string, templateId: string): Project {
  return { version: PROJECT_VERSION, name, templateId, media: [], slots: {} };
}

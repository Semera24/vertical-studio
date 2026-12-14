// Template manifest: what the operator can change. The editor reads only this to
// build its form. Shape follows docs/requirements.md ("Template system"), except
// that a text slot is limited by a measured box (width + line count + font
// range), not only by a character count.

import * as z from 'zod';

const slotKey = z.string().regex(/^[a-z][a-zA-Z0-9]*$/, 'slot keys are camelCase letters and digits');
const hexColour = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'colours are #rrggbb');

export const TRANSITION_FAMILIES = ['cut', 'crossfade', 'slide', 'zoom-push', 'wipe'] as const;
export const CAPTION_STYLES = ['plain', 'bold-bottom', 'word-highlight', 'boxed', 'karaoke'] as const;

const mediaSlot = z.strictObject({
  key: slotKey,
  type: z.literal('media'),
  label: z.string().min(1).optional(),
  accepts: z.array(z.enum(['video', 'image'])).min(1),
  /** Longest part of a video clip used, in seconds. */
  maxDuration: z.number().positive().optional(),
  required: z.boolean().default(false),
});

const imageSlot = z.strictObject({
  key: slotKey,
  type: z.literal('image'),
  label: z.string().min(1).optional(),
  required: z.boolean().default(false),
});

const textFit = z
  .strictObject({
    /** Box width in pixels at 1080x1920. */
    width: z.number().int().min(40).max(1080),
    maxLines: z.number().int().min(1).max(6),
    maxPx: z.number().int().min(12).max(400),
    minPx: z.number().int().min(12).max(400),
    /** Allow a word wider than the box to be split between characters. */
    wordSplit: z.boolean().default(false),
    /** 'truncate' ends with "…"; 'shrink' never drops characters (phone, price). */
    overflow: z.enum(['truncate', 'shrink']).default('truncate'),
  })
  .refine((f) => f.minPx <= f.maxPx, { message: 'minPx must not be larger than maxPx' });

const textSlot = z.strictObject({
  key: slotKey,
  type: z.literal('text'),
  label: z.string().min(1).optional(),
  lang: z.array(z.enum(['am', 'en'])).min(1).default(['am', 'en']),
  pattern: z.enum(['phone']).optional(),
  /** Soft hint for the form only. The real limit is `fit`. */
  maxChars: z.number().int().positive().optional(),
  fit: textFit,
  /** Sample text for previews and tests. Never drawn when the slot is empty. */
  example: z.string().optional(),
  required: z.boolean().default(false),
});

export const slotSchema = z.discriminatedUnion('type', [mediaSlot, imageSlot, textSlot]);

export const manifestSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'ids are lowercase words joined by "-"'),
    name: z.string().min(1),
    tags: z.array(z.string().min(1)).default([]),
    format: z.strictObject({
      width: z.literal(1080),
      height: z.literal(1920),
      fps: z.literal(30),
      /** Seconds. */
      duration: z.number().positive().max(180),
    }),
    slots: z.array(slotSchema).min(1),
    theme: z.strictObject({
      primary: hexColour,
      secondary: hexColour.optional(),
      font: z.string().min(1),
    }),
    transition: z
      .strictObject({
        family: z.enum(TRANSITION_FAMILIES),
        /** Seconds; the motion library allows 0.2–0.6. */
        duration: z.number().min(0.2).max(0.6),
      })
      .default({ family: 'crossfade', duration: 0.4 }),
    music: z
      .strictObject({
        default: z.string().min(1).nullable().default(null),
        duckUnderVoice: z.boolean().default(true),
      })
      .default({ default: null, duckUnderVoice: true }),
    captions: z
      .strictObject({
        supported: z.boolean(),
        style: z.enum(CAPTION_STYLES).default('bold-bottom'),
      })
      .default({ supported: false, style: 'bold-bottom' }),
  })
  .superRefine((m, ctx) => {
    const seen = new Set<string>();
    m.slots.forEach((slot, i) => {
      if (seen.has(slot.key)) {
        ctx.addIssue({ code: 'custom', message: `duplicate slot key "${slot.key}"`, path: ['slots', i, 'key'] });
      }
      seen.add(slot.key);
    });
  });

export type Manifest = z.infer<typeof manifestSchema>;
export type Slot = z.infer<typeof slotSchema>;
export type MediaSlot = Extract<Slot, { type: 'media' }>;
export type ImageSlot = Extract<Slot, { type: 'image' }>;
export type TextSlot = Extract<Slot, { type: 'text' }>;
export type TransitionFamily = (typeof TRANSITION_FAMILIES)[number];
export type CaptionStyleId = (typeof CAPTION_STYLES)[number];

export type ParseResult = { ok: true; manifest: Manifest } | { ok: false; error: string };

/** Validates unknown JSON. On failure, `error` is a readable list of problems. */
export function parseManifest(json: unknown): ParseResult {
  const result = manifestSchema.safeParse(json);
  return result.success ? { ok: true, manifest: result.data } : { ok: false, error: z.prettifyError(result.error) };
}

export function findTextSlot(manifest: Manifest, key: string): TextSlot | undefined {
  return manifest.slots.find((s): s is TextSlot => s.type === 'text' && s.key === key);
}

export function mediaSlots(manifest: Manifest): MediaSlot[] {
  return manifest.slots.filter((s): s is MediaSlot => s.type === 'media');
}

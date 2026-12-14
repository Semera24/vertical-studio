// Template manifest: what the operator can change. The editor reads only this to
// build its form. Shape follows docs/requirements.md ("Template system"), except
// that a text slot is limited by a measured box (width + line count + font
// range), not only by a character count.

import * as z from 'zod';
import { TRANSITION_IDS } from '../motion/transitions';

const slotKey = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9]*$/, 'slot keys are camelCase letters and digits')
  .describe('Unique name of the slot inside this template; the scene reads inputs by this key.');
const hexColour = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'colours are #rrggbb');

export const CAPTION_STYLES = ['plain', 'bold-bottom', 'word-highlight', 'boxed', 'karaoke'] as const;

const mediaSlot = z.strictObject({
  key: slotKey,
  type: z.literal('media').describe('A video clip or photo slot.'),
  label: z.string().min(1).optional().describe('Name shown in the editor form; the key is used when missing.'),
  accepts: z.array(z.enum(['video', 'image'])).min(1).describe('Which media kinds the slot takes.'),
  /** Longest part of a video clip used, in seconds. */
  maxDuration: z.number().positive().optional().describe('Longest part of a video clip used, in seconds.'),
  required: z.boolean().default(false).describe('Export is blocked while a required slot is empty.'),
});

const imageSlot = z.strictObject({
  key: slotKey,
  type: z.literal('image').describe('A still image slot, such as a logo.'),
  label: z.string().min(1).optional().describe('Name shown in the editor form; the key is used when missing.'),
  required: z.boolean().default(false).describe('Export is blocked while a required slot is empty.'),
});

const textFit = z
  .strictObject({
    /** Box width in pixels at 1080x1920. */
    width: z.number().int().min(40).max(1080).describe('Box width in pixels at 1080x1920.'),
    maxLines: z.number().int().min(1).max(6).describe('Most lines the text may use.'),
    maxPx: z.number().int().min(12).max(400).describe('Largest font size in pixels; text starts here.'),
    minPx: z.number().int().min(12).max(400).describe('Smallest font size the text shrinks to; must not exceed maxPx.'),
    /** Allow a word wider than the box to be split between characters. */
    wordSplit: z.boolean().default(false).describe('Allow a word wider than the box to be split between characters.'),
    /** 'truncate' ends with "…"; 'shrink' never drops characters (phone, price). */
    overflow: z
      .enum(['truncate', 'shrink'])
      .default('truncate')
      .describe('"truncate" ends with "…" at minPx; "shrink" keeps shrinking and never drops characters.'),
  })
  .refine((f) => f.minPx <= f.maxPx, { message: 'minPx must not be larger than maxPx' });

const textSlot = z.strictObject({
  key: slotKey,
  type: z.literal('text').describe('A text slot, fitted into a measured box.'),
  label: z.string().min(1).optional().describe('Name shown in the editor form; the key is used when missing.'),
  lang: z.array(z.enum(['am', 'en'])).min(1).default(['am', 'en']).describe('Languages the slot is tested with.'),
  pattern: z.enum(['phone']).optional().describe('Input check applied by the form.'),
  /** Soft hint for the form only. The real limit is `fit`. */
  maxChars: z.number().int().positive().optional().describe('Soft hint for the form counter only; the real limit is fit.'),
  fit: textFit.describe('The measured box the text must fit in.'),
  /** Sample text for previews and tests. Never drawn when the slot is empty. */
  example: z.string().optional().describe('Sample text for previews and tests; never drawn when the slot is empty.'),
  required: z.boolean().default(false).describe('Export is blocked while a required slot is empty.'),
});

export const slotSchema = z.discriminatedUnion('type', [mediaSlot, imageSlot, textSlot]);

export const manifestSchema = z
  .strictObject({
    id: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'ids are lowercase words joined by "-"')
      .describe('Template id, also its folder name.'),
    name: z.string().min(1).describe('Name shown in the gallery.'),
    tags: z.array(z.string().min(1)).default([]).describe('Use-case tags for the gallery filter.'),
    format: z
      .strictObject({
        width: z.literal(1080).describe('Output width in pixels.'),
        height: z.literal(1920).describe('Output height in pixels.'),
        fps: z.literal(30).describe('Frames per second.'),
        /** Seconds. */
        duration: z.number().positive().max(180).describe('Video length in seconds (the longest, when the length is variable).'),
        variable: z
          .strictObject({
            minDuration: z.number().positive().describe('Shortest video, seconds.'),
            fixedS: z.number().min(0).describe('Seconds that do not depend on the clips (title and end card).'),
            perClipS: z.number().positive().describe('Seconds added per filled media slot.'),
          })
          .optional()
          .describe('Optional: the length follows the number of filled clips, clamped between minDuration and duration.'),
      })
      .describe('Output format; only 1080x1920 at 30 fps is allowed.'),
    slots: z.array(slotSchema).min(1).describe('What the operator fills in; keys must be unique.'),
    theme: z
      .strictObject({
        primary: hexColour.describe('Main brand colour, #rrggbb.'),
        secondary: hexColour.optional().describe('Second brand colour, #rrggbb.'),
        font: z.string().min(1).describe('Font family; must be one of the bundled fonts.'),
      })
      .describe('Colours and font.'),
    transition: z
      .strictObject({
        /** A transition from src/motion/transitions.ts; the template's one family. */
        id: z.enum(TRANSITION_IDS).describe('Transition family from src/motion/transitions.ts.'),
        /** Seconds; the motion library allows 0.2–0.6. */
        duration: z.number().min(0.2).max(0.6).describe('Seconds.'),
      })
      .default({ id: 'crossfade', duration: 0.4 })
      .describe('The one transition family used between clips.'),
    music: z
      .strictObject({
        default: z.string().min(1).nullable().default(null).describe('Library track id, or null for no music.'),
        duckUnderVoice: z.boolean().default(true).describe('Lower the music while a voice is speaking.'),
      })
      .default({ default: null, duckUnderVoice: true })
      .describe('Background music.'),
    captions: z
      .strictObject({
        supported: z.boolean().describe('Whether the template shows captions.'),
        style: z.enum(CAPTION_STYLES).default('bold-bottom').describe('Caption style from src/captions/styles.ts.'),
      })
      .default({ supported: false, style: 'bold-bottom' })
      .describe('Caption settings.'),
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

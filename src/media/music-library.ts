// Built-in music library manifest (A1). Every track must carry a licence note,
// so nothing without a recorded licence can be offered to the operator.

import * as z from 'zod';
import { normaliseRelativePath } from '../project/paths';

const relativeFile = z.string().transform((value, ctx) => {
  const r = normaliseRelativePath(value);
  if (!r.ok) {
    ctx.addIssue({ code: 'custom', message: r.error });
    return z.NEVER;
  }
  return r.path;
});

export const licenceSchema = z
  .strictObject({
    /** Licence name, e.g. "Pixabay Content License" or "CC BY 4.0". */
    name: z.string().trim().min(2),
    /** Where the track and licence came from (URL or description). */
    source: z.string().trim().min(2),
    /** Plain-language note: what the licence allows, checked by whom and when. Required. */
    note: z.string().trim().min(10, 'licence note must say what is allowed (at least 10 characters)'),
    commercialUse: z.literal(true, { message: 'only tracks cleared for commercial use may be in the library' }),
    attributionRequired: z.boolean(),
    /** Text to show when attribution is required. */
    attribution: z.string().trim().min(2).optional(),
  })
  .refine((l) => !l.attributionRequired || l.attribution !== undefined, {
    message: 'attribution text is required when attributionRequired is true',
    path: ['attribution'],
  });

export const MOODS = ['warm', 'calm', 'upbeat', 'energetic', 'happy', 'romantic', 'serious', 'inspiring', 'festive', 'traditional'] as const;

export const musicTrackSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  title: z.string().trim().min(1),
  /** Relative to the library folder. */
  file: relativeFile,
  mood: z.array(z.enum(MOODS)).min(1),
  durationS: z.number().positive(),
  bpm: z.number().positive().optional(),
  licence: licenceSchema,
});

export const musicLibrarySchema = z
  .strictObject({
    version: z.literal(1),
    tracks: z.array(musicTrackSchema),
  })
  .superRefine((lib, ctx) => {
    const ids = new Set<string>();
    lib.tracks.forEach((t, i) => {
      if (ids.has(t.id)) ctx.addIssue({ code: 'custom', message: `duplicate track id "${t.id}"`, path: ['tracks', i, 'id'] });
      ids.add(t.id);
    });
  });

export type MusicTrack = z.infer<typeof musicTrackSchema>;
export type MusicLibrary = z.infer<typeof musicLibrarySchema>;
export type Mood = (typeof MOODS)[number];

export type LibraryResult = { ok: true; library: MusicLibrary } | { ok: false; error: string };

export function parseMusicLibrary(json: unknown): LibraryResult {
  const r = musicLibrarySchema.safeParse(json);
  return r.success ? { ok: true, library: r.data } : { ok: false, error: z.prettifyError(r.error) };
}

/** Tracks with the mood, at least `minDurationS` long (so they cover the video), shortest first. */
export function findTracks(library: MusicLibrary, options: { mood?: Mood; minDurationS?: number } = {}): MusicTrack[] {
  return library.tracks
    .filter((t) => (options.mood ? t.mood.includes(options.mood) : true))
    .filter((t) => t.durationS >= (options.minDurationS ?? 0))
    .sort((a, b) => a.durationS - b.durationS || a.id.localeCompare(b.id));
}

/** Shown when the operator imports their own audio (A2). */
export const IMPORTED_AUDIO_WARNING =
  'You imported your own audio. Make sure you have the right to use it in a commercial video; licensing is your responsibility.';

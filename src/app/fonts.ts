// Moved here from spikes/s4-text (the spike re-exports it) so the app and gallery share it.
// Loads Noto Sans Ethiopic from the @fontsource/noto-sans-ethiopic package (SIL OFL 1.1)
// with the FontFace API. The package splits the font into an Ethiopic and a Latin file;
// both are registered under one family with their unicode ranges (copied from the
// package's 400.css), so mixed lines like "Coffee 120 ETB ቡና" use one family.
// Vite copies the files into the build, so the page works offline.

import ethiopic400 from '@fontsource/noto-sans-ethiopic/files/noto-sans-ethiopic-ethiopic-400-normal.woff2?url';
import ethiopic700 from '@fontsource/noto-sans-ethiopic/files/noto-sans-ethiopic-ethiopic-700-normal.woff2?url';
import latin400 from '@fontsource/noto-sans-ethiopic/files/noto-sans-ethiopic-latin-400-normal.woff2?url';
import latin700 from '@fontsource/noto-sans-ethiopic/files/noto-sans-ethiopic-latin-700-normal.woff2?url';

export const FAMILY = 'Noto Sans Ethiopic';
/** A family that does not exist, to show what a missing font falls back to. */
export const MISSING_FAMILY = 'No Such Font S4';

const ETHIOPIC_RANGE = 'U+030E,U+1200-1399,U+2D80-2DDE,U+AB01-AB2E,U+1E7E0-1E7E6,U+1E7E8-1E7EB,U+1E7ED-1E7EE,U+1E7F0-1E7FE';
const LATIN_RANGE =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';

const FACES = [
  { label: 'Ethiopic 400', url: ethiopic400, weight: '400', range: ETHIOPIC_RANGE },
  { label: 'Ethiopic 700', url: ethiopic700, weight: '700', range: ETHIOPIC_RANGE },
  { label: 'Latin 400', url: latin400, weight: '400', range: LATIN_RANGE },
  { label: 'Latin 700', url: latin700, weight: '700', range: LATIN_RANGE },
] as const;

export interface FaceResult {
  label: string;
  status: FontFaceLoadStatus;
  error: string | null;
  ms: number;
}

export interface FontCheck {
  query: string;
  sample: string;
  result: boolean;
}

/** The page's font set, or the worker's (an export worker draws text too). */
export function fontSet(): FontFaceSet {
  if (typeof document !== 'undefined') return document.fonts;
  const g: unknown = globalThis;
  if (typeof g === 'object' && g !== null && 'fonts' in g && g.fonts instanceof FontFaceSet) return g.fonts;
  throw new Error('This browser has no font loading API here.');
}

/** Loads every face and waits for all of them before returning. Works in a page and in a worker. */
export async function loadFonts(): Promise<FaceResult[]> {
  const fonts = fontSet();
  const results: FaceResult[] = [];
  await Promise.all(
    FACES.map(async (f) => {
      const face = new FontFace(FAMILY, `url(${f.url}) format('woff2')`, { weight: f.weight, unicodeRange: f.range });
      const started = performance.now();
      let error: string | null = null;
      try {
        await face.load();
        fonts.add(face);
      } catch (e) {
        error = String(e);
      }
      results.push({ label: f.label, status: face.status, error, ms: performance.now() - started });
    }),
  );
  // Every face.load() above has already settled. In a worker, Chromium never
  // resolves fonts.ready (seen in Q17), so it is awaited only in a page.
  if (typeof document !== 'undefined') await fonts.ready;
  return results.sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * document.fonts.check() for the loaded family and for a missing one.
 * Note: check() returns true when no font face in the set matches the family, because
 * nothing needs loading. A true for the missing family does not mean it exists.
 */
export function fontChecks(): FontCheck[] {
  const queries: Array<[string, string]> = [
    [`400 40px "${FAMILY}"`, 'ቡና'],
    [`700 40px "${FAMILY}"`, 'ቡና'],
    [`400 40px "${FAMILY}"`, 'Coffee 120'],
    [`700 40px "${FAMILY}"`, 'Coffee 120'],
    [`400 40px "${MISSING_FAMILY}"`, 'ቡና'],
  ];
  return queries.map(([query, sample]) => ({ query, sample, result: document.fonts.check(query, sample) }));
}

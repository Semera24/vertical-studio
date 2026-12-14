// Caption import and export: JSON (our own format, validated) and SRT.

import * as z from 'zod';
import { emptyTrack, sortCues, trackSchema, type CaptionLanguage, type CaptionTrack, type Cue } from './model';

export type ImportResult = { ok: true; track: CaptionTrack } | { ok: false; error: string };

export function trackToJson(track: CaptionTrack): string {
  return `${JSON.stringify(sortCues(track), null, 2)}\n`;
}

export function trackFromJson(text: string): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    return { ok: false, error: `Not valid JSON: ${String(error)}` };
  }
  const parsed = trackSchema.safeParse(data);
  return parsed.success ? { ok: true, track: sortCues(parsed.data) } : { ok: false, error: z.prettifyError(parsed.error) };
}

/** 3723.5 -> "01:02:03,500". */
export function formatSrtTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const rest = ms % 1000;
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(rest, 3)}`;
}

/** "01:02:03,500" or "01:02:03.500" -> 3723.5; null if not a time. */
export function parseSrtTime(text: string): number | null {
  const m = /^\s*(\d+):(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*$/.exec(text);
  if (!m) return null;
  const [, h, min, s, frac] = m;
  return Number(h) * 3600 + Number(min) * 60 + Number(s) + Number((frac ?? '0').padEnd(3, '0')) / 1000;
}

export function trackToSrt(track: CaptionTrack): string {
  return sortCues(track)
    .cues.map((c, i) => `${i + 1}\r\n${formatSrtTime(c.start)} --> ${formatSrtTime(c.end)}\r\n${c.text.replace(/\r?\n/g, '\r\n')}\r\n`)
    .join('\r\n');
}

/**
 * Parses SRT. Accepts LF or CRLF, a UTF-8 BOM, "." or "," before milliseconds,
 * missing or wrong index numbers, and simple <b>/<i>/<font> tags (removed).
 * Word timings are not part of SRT, so cues have none.
 */
export function trackFromSrt(text: string, language: CaptionLanguage = 'am'): ImportResult {
  const blocks = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter((b) => b.length > 0);
  const cues: Cue[] = [];
  for (const [n, block] of blocks.entries()) {
    const lines = block.split('\n');
    const timeIndex = lines.findIndex((l) => l.includes('-->'));
    if (timeIndex < 0) return { ok: false, error: `Block ${n + 1} has no "-->" time line.` };
    const [from, to] = (lines[timeIndex] ?? '').split('-->');
    const start = parseSrtTime(from ?? '');
    // Ignore position hints after the end time ("00:00:02,000 X1:100 …").
    const end = parseSrtTime((to ?? '').trim().split(/\s+/)[0] ?? '');
    if (start === null || end === null) return { ok: false, error: `Block ${n + 1} has a bad time line: "${lines[timeIndex]}".` };
    const body = lines
      .slice(timeIndex + 1)
      .join('\n')
      .replace(/<\/?(b|i|u|font)[^>]*>/gi, '')
      .trim();
    cues.push({ id: `c${cues.length + 1}`, start, end, text: body });
  }
  return { ok: true, track: sortCues({ ...emptyTrack(language), cues }) };
}

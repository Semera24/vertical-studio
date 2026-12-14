// Plain-text S3 report. Pure: same input, same text.

import type { DuckingSettings } from '../../../src/media/audio-ducking';
import { formatDbfs } from '../../../src/media/audio-levels';
import { SYNC_PASS_MS } from './util';

export interface LevelRow {
  name: string;
  peakDb: number;
  rmsDb: number;
}

export interface S3ExportResult {
  mode: 'test' | 'files';
  voiceName: string;
  musicName: string;
  durationS: number;
  mixMs: number;
  audioEncodeMs: number;
  totalMs: number;
  bytes: number;
  videoCodec: string;
  audioCodec: string;
  audioPackets: number;
  /** Lowest music gain the ducking curve reached, in dB. */
  duckMinDb: number;
  /** Fraction of 50 ms windows detected as voice. */
  voiceFraction: number;
}

export interface S3SyncResult {
  /** Click found in the decoded MP4 audio, seconds. Null if no audio track. */
  clickS: number | null;
  /** Flash frame found in the decoded MP4 video, seconds. Null if not found. */
  flashS: number | null;
  /** First timestamp of the audio and video tracks in the file. */
  audioStartS: number | null;
  videoStartS: number | null;
}

export interface S3ReportInput {
  userAgent: string;
  aacConfigText: string;
  aacSupported: boolean | string | null;
  ducking: DuckingSettings;
  exportResult: S3ExportResult | null;
  sync: S3SyncResult | null;
  levels: readonly LevelRow[];
}

function mb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB (${bytes} bytes)`;
}

/** Offset in ms and pass/fail, or a reason it could not be measured. */
export function syncVerdict(sync: S3SyncResult): { offsetMs: number | null; text: string } {
  if (sync.clickS === null) return { offsetMs: null, text: 'FAIL: no audio track or no click found' };
  if (sync.flashS === null) return { offsetMs: null, text: 'FAIL: flash frame not found in the video' };
  const offsetMs = (sync.clickS - sync.flashS) * 1000;
  const pass = Math.abs(offsetMs) <= SYNC_PASS_MS;
  const sign = offsetMs >= 0 ? '+' : '';
  return {
    offsetMs,
    text: `${pass ? 'PASS' : 'FAIL'}: sound ${sign}${offsetMs.toFixed(1)} ms relative to picture (limit ±${SYNC_PASS_MS} ms)`,
  };
}

export function formatS3Report(input: S3ReportInput): string {
  const lines: string[] = [];
  lines.push('S3 audio proof report');
  lines.push('');
  lines.push('## Machine');
  lines.push(`User agent: ${input.userAgent}`);
  lines.push('');
  lines.push('## AAC support');
  lines.push(`AudioEncoder.isConfigSupported(${input.aacConfigText}):`);
  const s = input.aacSupported;
  lines.push(s === null ? '(not probed yet)' : s === true ? 'supported' : s === false ? 'NOT supported' : `error: ${s}`);
  lines.push('');
  lines.push('## Ducking settings');
  const d = input.ducking;
  lines.push(
    `depth ${d.depthDb} dB, threshold ${d.thresholdDb} dBFS, window ${d.windowMs} ms, attack ${d.attackMs} ms, release ${d.releaseMs} ms, lookahead ${d.lookaheadMs} ms, hold ${d.holdMs} ms`,
  );
  lines.push('');
  lines.push('## Export');
  const e = input.exportResult;
  if (!e) {
    lines.push('(not run yet)');
  } else {
    lines.push(`Mode: ${e.mode === 'test' ? 'test (generated voice, music and click)' : 'files'}`);
    lines.push(`Voice: ${e.voiceName}`);
    lines.push(`Music: ${e.musicName}`);
    lines.push(`Length: ${e.durationS.toFixed(3)} s, 1080x1920, 30 fps`);
    lines.push(`Mix (OfflineAudioContext): ${e.mixMs.toFixed(0)} ms`);
    lines.push(`AAC encode: ${e.audioEncodeMs.toFixed(0)} ms, ${e.audioPackets} packets`);
    lines.push(`Total export time (mix + encode + mux): ${(e.totalMs / 1000).toFixed(2)} s`);
    lines.push(`File size: ${mb(e.bytes)}`);
    lines.push(`Video codec reported: ${e.videoCodec}`);
    lines.push(`Audio codec reported: ${e.audioCodec}`);
    lines.push(`Voice detected in ${(e.voiceFraction * 100).toFixed(0)}% of windows; music gain went down to ${e.duckMinDb.toFixed(1)} dB`);
  }
  lines.push('');
  lines.push('## Sync (white flash and click at t = 1.000 s)');
  const sync = input.sync;
  if (!sync) {
    lines.push('(not measured yet; run test mode)');
  } else {
    const fmt = (v: number | null) => (v === null ? 'not found' : `${v.toFixed(4)} s`);
    lines.push(`Click found in decoded MP4 audio at: ${fmt(sync.clickS)}`);
    lines.push(`Flash frame in decoded MP4 video at: ${fmt(sync.flashS)}`);
    lines.push(`Audio track first timestamp: ${fmt(sync.audioStartS)}; video track first timestamp: ${fmt(sync.videoStartS)}`);
    lines.push(syncVerdict(sync).text);
  }
  lines.push('');
  lines.push('## Levels (no loudness normalisation applied)');
  if (input.levels.length === 0) lines.push('(not measured yet)');
  for (const l of input.levels) lines.push(`${l.name}: peak ${formatDbfs(l.peakDb)}, RMS ${formatDbfs(l.rmsDb)}`);
  return lines.join('\n');
}

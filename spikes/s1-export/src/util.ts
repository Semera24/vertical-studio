// Pure helpers for the S1 spike. Kept free of browser APIs so Vitest can test them.

import {
  frameDurationUs as sharedFrameDurationUs,
  frameTimestampUs as sharedFrameTimestampUs,
} from '../../../src/export/timing';
import type { HardwareAcceleration } from '../../../src/export/video-encode';

export type { HardwareAcceleration };

export const FPS = 30;
export const BITRATE = 8_000_000;
export const KEYFRAME_EVERY_FRAMES = 60; // one key frame every 2 s

export interface EncoderCandidate {
  codec: string;
  label: string;
  hardwareAcceleration: HardwareAcceleration;
}

// H.264 High profile (0x64). Level 4.0 (0x28) is the lowest level that fits
// 1080x1920 at 30 fps (8160 macroblocks per frame, limit 8192); 4.2 (0x2a) is
// a fallback in case an encoder rejects 4.0.
const HIGH_PROFILE_CODECS: ReadonlyArray<{ codec: string; label: string }> = [
  { codec: 'avc1.640028', label: 'H.264 High, level 4.0' },
  { codec: 'avc1.64002a', label: 'H.264 High, level 4.2' },
];

export const ACCELERATION_ORDER: readonly HardwareAcceleration[] = [
  'prefer-hardware',
  'no-preference',
  'prefer-software',
];

/** Every config to probe, in order of preference. */
export function encoderCandidates(): EncoderCandidate[] {
  const out: EncoderCandidate[] = [];
  for (const { codec, label } of HIGH_PROFILE_CODECS) {
    for (const hardwareAcceleration of ACCELERATION_ORDER) {
      out.push({ codec, label, hardwareAcceleration });
    }
  }
  return out;
}

/** Timestamp of a frame in microseconds. Shared code lives in src/export/timing.ts. */
export function frameTimestampUs(frameIndex: number, fps: number = FPS): number {
  return sharedFrameTimestampUs(frameIndex, fps);
}

/** Duration of a frame in microseconds. Shared code lives in src/export/timing.ts. */
export function frameDurationUs(frameIndex: number, fps: number = FPS): number {
  return sharedFrameDurationUs(frameIndex, fps);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** A file name that is valid on Windows and macOS (no colons or slashes). */
export function exportFileName(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp =
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `s1-export-${stamp}.mp4`;
}

// ---- Report --------------------------------------------------------------

export interface ProbeResult {
  candidate: EncoderCandidate;
  /** true / false from isConfigSupported, or the error text if it threw. */
  supported: boolean | string;
}

export interface ExportSummary {
  candidate: EncoderCandidate;
  decoderCodec: string;
  encodeMs: number;
  totalMs: number;
  bytes: number;
}

export interface BenchmarkRow {
  hardwareAcceleration: HardwareAcceleration;
  codec: string;
  /** 'not supported', an error message, or the measured result. */
  result: { encodeMs: number; bytes: number; decoderCodec: string } | string;
}

export interface ReportInput {
  userAgent: string;
  hardwareConcurrency: number | undefined;
  deviceMemoryGb: number | undefined;
  probes: readonly ProbeResult[];
  exportSummary: ExportSummary | null;
  benchmark: readonly BenchmarkRow[];
}

function supportedText(value: boolean | string): string {
  if (value === true) return 'supported';
  if (value === false) return 'not supported';
  return `error: ${value}`;
}

const seconds = (ms: number): string => `${(ms / 1000).toFixed(2)} s`;

/** Plain-text report for pasting back to a reviewer. Pure: same input, same text. */
export function formatReport(input: ReportInput): string {
  const lines: string[] = [];
  lines.push('S1 export proof report');
  lines.push('');
  lines.push('## Machine');
  lines.push(`User agent: ${input.userAgent}`);
  lines.push(`navigator.hardwareConcurrency: ${input.hardwareConcurrency ?? 'not available'}`);
  lines.push(
    `navigator.deviceMemory: ${input.deviceMemoryGb === undefined ? 'not available' : `${input.deviceMemoryGb} GB (browser rounds this value)`}`,
  );
  lines.push('');
  lines.push('## isConfigSupported results (1080x1920, 30 fps, 8 Mbps)');
  if (input.probes.length === 0) lines.push('(not run yet)');
  for (const p of input.probes) {
    lines.push(`${p.candidate.codec} (${p.candidate.label}) ${p.candidate.hardwareAcceleration}: ${supportedText(p.supported)}`);
  }
  lines.push('');
  lines.push('## Main export');
  const e = input.exportSummary;
  if (!e) {
    lines.push('(not run yet)');
  } else {
    lines.push(`Setting used: ${e.candidate.codec} (${e.candidate.label}), hardwareAcceleration=${e.candidate.hardwareAcceleration}`);
    lines.push(`Codec reported by encoder: ${e.decoderCodec}`);
    lines.push(`Encode + mux time: ${seconds(e.encodeMs)}`);
    lines.push(`Total incl. save: ${seconds(e.totalMs)}`);
    lines.push(`File size: ${formatBytes(e.bytes)} (${e.bytes} bytes)`);
  }
  lines.push('');
  lines.push('## Encoder benchmark (150 frames each)');
  if (input.benchmark.length === 0) {
    lines.push('(not run yet)');
  } else {
    lines.push('| hardwareAcceleration | codec | time | size | codec reported |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const row of input.benchmark) {
      if (typeof row.result === 'string') {
        lines.push(`| ${row.hardwareAcceleration} | ${row.codec} | ${row.result} | - | - |`);
      } else {
        lines.push(
          `| ${row.hardwareAcceleration} | ${row.codec} | ${seconds(row.result.encodeMs)} | ${formatBytes(row.result.bytes)} | ${row.result.decoderCodec} |`,
        );
      }
    }
  }
  return lines.join('\n');
}

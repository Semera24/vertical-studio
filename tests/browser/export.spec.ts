// Q17 automated browser test: exports a 5-second project made of generated
// media through the real worker pipeline and checks the MP4.
import { expect, test } from '@playwright/test';
import type { ExportCheckResult } from '../../src/app/export-check/main';

type Summary = Omit<ExportCheckResult, 'log'> & { attempts: number; reusedChunks: number };

declare global {
  interface Window {
    exportCheck?: {
      exportAndCheck(durationS: number, failAt?: number): Promise<ExportCheckResult>;
      cancelCheck(): Promise<{ canceled: boolean; message: string; closed: boolean | null }>;
      queueCheck(): Promise<{ order: string[]; maxRunning: number; states: string[] }>;
    };
  }
}

async function open(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.waitForFunction(() => window.exportCheck !== undefined);
}

function exportIn(page: import('@playwright/test').Page, durationS: number, failAt?: number): Promise<Summary> {
  return page.evaluate(
    async ([d, f]) => {
      const api = window.exportCheck;
      if (!api) throw new Error('export check page not ready');
      const r = await api.exportAndCheck(d, f ?? undefined);
      return { output: r.output, logText: r.logText, allClosed: r.allClosed, mainThreadMaxGapMs: r.mainThreadMaxGapMs, attempts: r.log.attempts, reusedChunks: r.log.reusedChunks };
    },
    [durationS, failAt ?? null] as const,
  );
}

test('exports a 5 s project with H.264 video and AAC audio at 1080x1920', async ({ page }) => {
  await open(page);
  const r = await exportIn(page, 5);
  console.log(r.logText);
  expect(r.output.hasVideo).toBe(true);
  expect(r.output.hasAudio).toBe(true);
  expect(r.output.width).toBe(1080);
  expect(r.output.height).toBe(1920);
  expect(r.output.videoDurationS).toBeCloseTo(5, 2);
  // AAC frames are 1024 samples, so the audio may run up to one frame (21 ms) longer.
  expect(Math.abs((r.output.audioDurationS ?? 0) - 5)).toBeLessThan(0.05);
  expect(Math.abs(r.output.containerDurationS - 5)).toBeLessThan(0.05);
  expect(r.output.videoCodec).toMatch(/^avc1\./);
  expect(r.output.audioCodec).toBe('mp4a.40.2');
  expect(r.output.audioChannels).toBe(2);
  expect(r.output.audioSampleRate).toBe(48000);
  expect(r.output.videoPackets).toBe(150);
  expect(r.output.decodedFrames).toBe(150);
  expect(r.output.keyFrameTimes).toEqual([0, 2, 4]);
  expect(r.allClosed).toBe(true);
  expect(r.attempts).toBe(1);
});

test('a failed attempt is retried from the last finished chunk', async ({ page }) => {
  await open(page);
  const r = await exportIn(page, 5, 75);
  expect(r.attempts).toBe(2);
  expect(r.reusedChunks).toBe(1);
  expect(r.output.videoPackets).toBe(150);
  expect(r.output.decodedFrames).toBe(150);
  expect(r.allClosed).toBe(true);
});

test('cancel stops the export and closes every frame', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => window.exportCheck?.cancelCheck());
  expect(r?.canceled).toBe(true);
  expect(r?.closed).toBe(true);
});

test('the queue runs one export at a time', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => window.exportCheck?.queueCheck());
  expect(r?.maxRunning).toBe(1);
  expect(r?.order).toEqual(['start A', 'end A', 'start B', 'end B']);
  expect(r?.states).toEqual(['done', 'done']);
});

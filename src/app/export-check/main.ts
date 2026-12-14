// Browser check for Q17. Exposes window.exportCheck for the Playwright test.
import { ALL_FORMATS, BlobSource, EncodedPacketSink, Input, VideoSampleSink } from 'mediabunny';
import { allClosed, formatExportLog, type AudioPayload, type ExportLog } from '../../export/job';
import { ExportFailure, runExport, type ExportResult } from '../../export/exporter';
import { renderMix } from '../../export/mix-render';
import { buildExportSpec } from '../../export/project-inputs';
import { ExportQueue } from '../../export/queue';
import { parseMixPlan } from '../../media/mix-plan';
import { newProject, type Project } from '../../project/schema';
import { manifest } from '../../templates/cafe-promo-01/scene';
import { makeClip, makeImage, makeMusic, makeVoice } from '../generated-media';

export interface OutputCheck {
  bytes: number;
  containerDurationS: number;
  videoDurationS: number | null;
  audioDurationS: number | null;
  width: number | null;
  height: number | null;
  hasVideo: boolean;
  hasAudio: boolean;
  videoCodec: string | null;
  audioCodec: string | null;
  audioChannels: number | null;
  audioSampleRate: number | null;
  frameAt1sDecodes: boolean;
  videoPackets: number;
  keyFrameTimes: number[];
  /** Frames that decode, reading the whole video track. */
  decodedFrames: number;
}

async function inspect(blob: Blob): Promise<OutputCheck> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    let frameAt1sDecodes = false;
    let videoPackets = 0;
    let decodedFrames = 0;
    const keyFrameTimes: number[] = [];
    if (video) {
      const sample = await new VideoSampleSink(video).getSample(1);
      frameAt1sDecodes = sample !== null;
      sample?.close();
      const packets = new EncodedPacketSink(video);
      for (let p = await packets.getFirstPacket(); p; p = await packets.getNextPacket(p)) {
        videoPackets++;
        if (p.type === 'key') keyFrameTimes.push(Math.round(p.timestamp * 1000) / 1000);
      }
      for await (const s of new VideoSampleSink(video).samples()) {
        decodedFrames++;
        s.close();
      }
    }
    return {
      bytes: blob.size,
      containerDurationS: await input.computeDuration(),
      videoDurationS: video ? await video.computeDuration() : null,
      audioDurationS: audio ? await audio.computeDuration() : null,
      width: video?.displayWidth ?? null,
      height: video?.displayHeight ?? null,
      hasVideo: video !== null,
      hasAudio: audio !== null,
      videoCodec: video ? await video.getCodecParameterString() : null,
      audioCodec: audio ? await audio.getCodecParameterString() : null,
      audioChannels: audio?.numberOfChannels ?? null,
      audioSampleRate: audio?.sampleRate ?? null,
      frameAt1sDecodes,
      videoPackets,
      keyFrameTimes,
      decodedFrames,
    };
  } finally {
    input.dispose();
  }
}

interface Prepared {
  project: Project;
  files: Map<string, Blob>;
  audio: AudioPayload;
  mixMs: number;
}

async function prepare(durationS: number): Promise<Prepared> {
  const files = new Map<string, Blob>([
    ['clip-a', await makeClip({ name: 'clip-a.mp4', width: 640, height: 360, seconds: 3, rotation: 90, colour: '#2e86de', codec: 'avc' })],
    ['clip-b', await makeClip({ name: 'clip-b.mp4', width: 640, height: 360, seconds: 3, rotation: 0, colour: '#10ac84', codec: 'avc' })],
    ['photo', await makeImage('photo.png', 900, 1200, '#ee5253', 'PHOTO')],
    ['logo', await makeImage('logo.png', 400, 400, '#222f3e', 'LOGO')],
  ]);
  const project: Project = {
    ...newProject('Export check', manifest.id),
    media: [
      { id: 'clip-a', path: 'media/clip-a.mp4', kind: 'video', originalName: 'clip-a.mp4' },
      { id: 'clip-b', path: 'media/clip-b.mp4', kind: 'video', originalName: 'clip-b.mp4' },
      { id: 'photo', path: 'media/photo.png', kind: 'image', originalName: 'photo.png' },
      { id: 'logo', path: 'media/logo.png', kind: 'image', originalName: 'logo.png' },
    ],
    slots: {
      clip1: { kind: 'media', mediaId: 'clip-a', focus: { x: 0.5, y: 0.3 } },
      clip2: { kind: 'media', mediaId: 'clip-b', trimStartS: 0.5 },
      clip3: { kind: 'media', mediaId: 'photo' },
      logo: { kind: 'media', mediaId: 'logo' },
      headline: { kind: 'text', value: 'ሰላም ካፌ Selam Cafe' },
      price: { kind: 'text', value: '120 ብር' },
      phone: { kind: 'text', value: '0911 23 45 67' },
    },
  };
  const plan = parseMixPlan({
    durationS,
    tracks: [
      { id: 'voice', role: 'voice', source: { kind: 'file', path: 'audio/voice.wav' }, startS: 0 },
      { id: 'music', role: 'music', source: { kind: 'file', path: 'audio/music.wav' }, startS: 0, gainDb: -6, fadeOutS: 1, duckUnderVoice: true },
    ],
  });
  if (!plan.ok) throw new Error(plan.error);
  const m0 = performance.now();
  const mix = await renderMix(plan.plan, new Map([['voice', makeVoice(48_000, durationS)], ['music', makeMusic(48_000, durationS)]]));
  return { project, files, audio: mix, mixMs: performance.now() - m0 };
}

function specFor(p: Prepared, durationS: number) {
  const r = buildExportSpec(p.project, manifest, (id) => p.files.get(id), { durationS });
  if (!r.ok) throw new Error(r.error);
  return r.spec;
}

export interface ExportCheckResult {
  output: OutputCheck;
  log: ExportLog;
  logText: string;
  allClosed: boolean;
  /** Largest gap between 16 ms timer ticks on the page during the export. */
  mainThreadMaxGapMs: number;
}

function watchMainThread(): () => number {
  let last = performance.now();
  let maxGap = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    maxGap = Math.max(maxGap, now - last);
    last = now;
  }, 16);
  return () => {
    clearInterval(timer);
    return Math.round(maxGap);
  };
}

async function exportAndCheck(durationS: number, failFirstAttemptAtFrame?: number): Promise<ExportCheckResult & { blob: Blob }> {
  const p = await prepare(durationS);
  const stop = watchMainThread();
  const result: ExportResult = await runExport(specFor(p, durationS), p.audio, { mixMs: p.mixMs, failFirstAttemptAtFrame });
  const gap = stop();
  return {
    blob: result.blob,
    output: await inspect(result.blob),
    log: result.log,
    logText: formatExportLog(result.log),
    allClosed: allClosed(result.log.counts),
    mainThreadMaxGapMs: gap,
  };
}

async function cancelCheck(): Promise<{ canceled: boolean; message: string; closed: boolean | null }> {
  const p = await prepare(10);
  const abort = new AbortController();
  try {
    await runExport(specFor(p, 10), p.audio, { signal: abort.signal, onProgress: (f) => f > 0.1 && abort.abort() });
    return { canceled: false, message: 'finished without canceling', closed: null };
  } catch (e) {
    if (e instanceof ExportFailure) return { canceled: e.code === 'canceled', message: e.message, closed: e.log.counts ? allClosed(e.log.counts) : null };
    return { canceled: false, message: String(e), closed: null };
  }
}

async function queueCheck(): Promise<{ order: string[]; maxRunning: number; states: string[] }> {
  const p = await prepare(2);
  const spec = specFor(p, 2);
  const order: string[] = [];
  let running = 0;
  let maxRunning = 0;
  const queue = new ExportQueue<string, ExportResult>(async (name, signal, onProgress) => {
    running++;
    maxRunning = Math.max(maxRunning, running);
    order.push(`start ${name}`);
    try {
      return await runExport(spec, p.audio, { signal, onProgress });
    } finally {
      order.push(`end ${name}`);
      running--;
    }
  });
  const a = queue.add('A');
  const b = queue.add('B');
  await queue.whenFinished(a);
  await queue.whenFinished(b);
  return { order, maxRunning, states: queue.list().map((e) => e.state) };
}

const api = { exportAndCheck, cancelCheck, queueCheck };
Object.assign(window, { exportCheck: api });

const out = document.getElementById('out');
const status = document.getElementById('status');
const show = (title: string, value: unknown) => {
  if (status) status.textContent = title;
  if (out) out.textContent = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
};
async function guarded(title: string, fn: () => Promise<unknown>) {
  show(`${title}…`, '');
  try {
    show(`${title}: done`, await fn());
  } catch (e) {
    show(`${title}: FAILED`, e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e));
  }
}
document.getElementById('run')?.addEventListener('click', () =>
  guarded('Export 5 s', async () => {
    const r = await exportAndCheck(5);
    const video = document.getElementById('video');
    if (video instanceof HTMLVideoElement) video.src = URL.createObjectURL(r.blob);
    return `${r.logText}\n\n${JSON.stringify({ output: r.output, allClosed: r.allClosed, mainThreadMaxGapMs: r.mainThreadMaxGapMs }, null, 2)}`;
  }),
);
document.getElementById('retry')?.addEventListener('click', () =>
  guarded('Retry test', async () => {
    const r = await exportAndCheck(5, 75);
    return `${r.logText}\n\n${JSON.stringify(r.output, null, 2)}`;
  }),
);
document.getElementById('cancel')?.addEventListener('click', () => guarded('Cancel test', cancelCheck));
document.getElementById('queue')?.addEventListener('click', () => guarded('Queue test', queueCheck));

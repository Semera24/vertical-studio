// Browser check for Q14: probing with generated media. Run with `npm run media-check`.
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, type Rotation } from 'mediabunny';
import { openOpfsCache, type MediaCache } from '../../media/cache';
import type { MediaItem } from '../../media/model';
import { createMediaItem, PROBE_ENTRY } from '../../media/probe';

interface ClipSpec {
  name: string;
  width: number;
  height: number;
  seconds: number;
  rotation: Rotation;
  colour: string;
  codec: 'avc' | 'hevc';
}

async function makeClip(spec: ClipSpec): Promise<File> {
  const canvas = new OffscreenCanvas(spec.width, spec.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat(), target });
  const source = new CanvasSource(canvas, { codec: spec.codec, bitrate: 2_000_000, keyFrameInterval: 1 });
  output.addVideoTrack(source, { rotation: spec.rotation, frameRate: 30 });
  await output.start();
  const frames = Math.round(spec.seconds * 30);
  for (let i = 0; i < frames; i++) {
    ctx.fillStyle = spec.colour;
    ctx.fillRect(0, 0, spec.width, spec.height);
    // An arrow pointing "up" in stored pixels, plus the frame number.
    ctx.fillStyle = spec.colour === '#050505' ? '#151515' : '#ffffff';
    ctx.font = `${Math.round(spec.height / 8)}px sans-serif`;
    ctx.fillText(`↑ ${i}`, spec.width * 0.1, spec.height * 0.5);
    await source.add(i / 30, 1 / 30);
  }
  await output.finalize();
  const buffer = target.buffer;
  if (!buffer) throw new Error('no output');
  return new File([buffer], spec.name, { type: 'video/mp4' });
}

async function makeImage(name: string, w: number, h: number): Promise<File> {
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(0, 0, w, h);
  return new File([await canvas.convertToBlob({ type: 'image/png' })], name, { type: 'image/png' });
}

interface Expectation {
  decodable: boolean;
  reason?: string;
  display?: [number, number];
  rotation?: number;
  warnings: string[];
}

export interface CheckRow {
  name: string;
  expected: Expectation;
  item: MediaItem;
  pass: boolean;
  notes: string[];
}

function compare(item: MediaItem, e: Expectation): string[] {
  const notes: string[] = [];
  if (item.decodable.ok !== e.decodable) notes.push(`decodable ${item.decodable.ok} (expected ${e.decodable})`);
  if (!item.decodable.ok && e.reason && item.decodable.reason !== e.reason) notes.push(`reason ${item.decodable.reason} (expected ${e.reason})`);
  if (!item.decodable.ok && item.decodable.message.length < 20) notes.push('message too short');
  const info = item.info;
  if (e.display) {
    if (!info || info.kind === 'audio') notes.push('no picture info');
    else if (info.displayWidth !== e.display[0] || info.displayHeight !== e.display[1]) notes.push(`display ${info.displayWidth}x${info.displayHeight} (expected ${e.display.join('x')})`);
  }
  if (e.rotation !== undefined && (!info || info.kind !== 'video' || info.rotation !== e.rotation)) notes.push(`rotation ${info && info.kind === 'video' ? info.rotation : '?'} (expected ${e.rotation})`);
  const codes = item.warnings.map((w) => w.code).sort();
  if (codes.join(',') !== [...e.warnings].sort().join(',')) notes.push(`warnings [${codes.join(', ')}] (expected [${e.warnings.join(', ')}])`);
  return notes;
}

function cell(text: string, cls = ''): HTMLTableCellElement {
  const td = document.createElement('td');
  td.textContent = text;
  if (cls) td.className = cls;
  return td;
}

function show(row: { name: string; expected: string; pass: boolean | null; item: MediaItem }): void {
  const tbody = document.querySelector('#results tbody');
  if (!tbody) return;
  const tr = document.createElement('tr');
  const info = row.item.info;
  const infoText = !info
    ? '—'
    : info.kind === 'video'
      ? `${info.codecString ?? info.codec} ${info.codedWidth}x${info.codedHeight} rot ${info.rotation} → ${info.displayWidth}x${info.displayHeight}, ${info.durationS.toFixed(2)} s, ${info.fps.toFixed(1)} fps`
      : info.kind === 'image'
        ? `image ${info.displayWidth}x${info.displayHeight}`
        : `audio ${info.codec} ${info.durationS.toFixed(2)} s`;
  tr.append(
    cell(row.name),
    cell(row.expected),
    cell(row.pass === null ? '—' : row.pass ? 'PASS' : 'FAIL', row.pass === null ? '' : row.pass ? 'ok' : 'bad'),
    cell(infoText),
    cell(row.item.decodable.ok ? 'yes' : `${row.item.decodable.reason}: ${row.item.decodable.message}`, 'msg'),
    cell(row.item.warnings.map((w) => w.code).join(', ') || '—'),
  );
  tbody.append(tr);
}

async function codecSupport(): Promise<Record<string, boolean | string>> {
  const out: Record<string, boolean | string> = {};
  const tryDecode = async (label: string, config: VideoDecoderConfig) => {
    try {
      out[label] = (await VideoDecoder.isConfigSupported(config)).supported === true;
    } catch (e) {
      out[label] = String(e);
    }
  };
  await tryDecode('decode H.264 High 1080p', { codec: 'avc1.640028', codedWidth: 1920, codedHeight: 1080 });
  await tryDecode('decode HEVC Main 4K', { codec: 'hvc1.1.6.L153.B0', codedWidth: 3840, codedHeight: 2160 });
  await tryDecode('decode HEVC Main10 4K', { codec: 'hvc1.2.4.L153.B0', codedWidth: 3840, codedHeight: 2160 });
  try {
    out['encode HEVC 640x360'] = (await VideoEncoder.isConfigSupported({ codec: 'hvc1.1.6.L93.B0', width: 640, height: 360 })).supported === true;
  } catch (e) {
    out['encode HEVC 640x360'] = String(e);
  }
  return out;
}

async function run(): Promise<void> {
  const status = document.getElementById('status');
  const set = (t: string) => status && (status.textContent = t);
  set('Generating…');
  const codecs = await codecSupport();
  const pre = document.getElementById('codecs');
  if (pre) pre.textContent = JSON.stringify(codecs, null, 2);

  let cache: MediaCache | null = null;
  try {
    cache = await openOpfsCache();
  } catch (e) {
    set(String(e));
  }

  const cases: Array<{ file: () => Promise<File>; expected: Expectation }> = [
    { file: () => makeClip({ name: 'phone-portrait-rot90.mp4', width: 640, height: 360, seconds: 2, rotation: 90, colour: '#3a7bd5', codec: 'avc' }), expected: { decodable: true, display: [360, 640], rotation: 90, warnings: [] } },
    { file: () => makeClip({ name: 'landscape.mp4', width: 640, height: 360, seconds: 2, rotation: 0, colour: '#3a7bd5', codec: 'avc' }), expected: { decodable: true, display: [640, 360], rotation: 0, warnings: ['horizontal'] } },
    { file: () => makeClip({ name: 'dark.mp4', width: 360, height: 640, seconds: 2, rotation: 0, colour: '#050505', codec: 'avc' }), expected: { decodable: true, display: [360, 640], warnings: ['very-dark'] } },
    { file: () => makeClip({ name: 'short.mp4', width: 360, height: 640, seconds: 0.5, rotation: 0, colour: '#3a7bd5', codec: 'avc' }), expected: { decodable: true, display: [360, 640], warnings: ['too-short'] } },
    { file: () => makeImage('photo.png', 300, 400), expected: { decodable: true, display: [300, 400], warnings: [] } },
    { file: async () => new File(['hello'], 'notes.txt', { type: 'text/plain' }), expected: { decodable: false, reason: 'unsupported-file-type', warnings: [] } },
    { file: async () => new File([new Uint8Array(4096).fill(7)], 'broken.mp4', { type: 'video/mp4' }), expected: { decodable: false, reason: 'unreadable-file', warnings: [] } },
  ];
  if (codecs['encode HEVC 640x360'] === true) {
    // An HEVC file made on this machine: decodable only if the decoder says so.
    const hevcDecodes = codecs['decode HEVC Main 4K'] === true;
    cases.push({
      file: () => makeClip({ name: 'hevc.mp4', width: 360, height: 640, seconds: 1, rotation: 0, colour: '#3a7bd5', codec: 'hevc' }),
      expected: hevcDecodes ? { decodable: true, display: [360, 640], warnings: [] } : { decodable: false, reason: 'unsupported-codec', warnings: [] },
    });
  }

  const rows: CheckRow[] = [];
  let id = 0;
  for (const c of cases) {
    const file = await c.file();
    set(`Probing ${file.name}…`);
    if (cache) await cache.remove((await createMediaItem(file, 'tmp', null)).hash);
    const item = await createMediaItem(file, `m${++id}`, cache);
    const notes = compare(item, c.expected);
    rows.push({ name: file.name, expected: c.expected, item, pass: notes.length === 0, notes });
    show({ name: file.name, expected: JSON.stringify(c.expected), pass: notes.length === 0, item });
  }

  // Cache round trip: the second probe of the same file must come from OPFS.
  let cacheCheck = 'skipped (no OPFS)';
  if (cache) {
    const file = await makeClip({ name: 'cache.mp4', width: 360, height: 640, seconds: 2, rotation: 0, colour: '#3a7bd5', codec: 'avc' });
    const first = await createMediaItem(file, 'c1', cache);
    const stored = await cache.getJson(first.hash, PROBE_ENTRY);
    const second = await createMediaItem(file, 'c2', cache);
    const same = JSON.stringify(first.info) === JSON.stringify(second.info) && second.decodable.ok;
    cacheCheck = stored && same ? 'PASS' : `FAIL (stored ${stored !== null}, same ${same})`;
    await cache.remove(first.hash);
  }

  const passed = rows.filter((r) => r.pass).length;
  set(`${passed} of ${rows.length} passed; OPFS cache: ${cacheCheck}`);
  Object.assign(window, { __mediaCheck: { rows: rows.map((r) => ({ name: r.name, pass: r.pass, notes: r.notes, item: r.item })), codecs, cacheCheck } });
}

document.getElementById('run')?.addEventListener('click', () => void run());
document.getElementById('files')?.addEventListener('change', async (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.files) return;
  let cache: MediaCache | null = null;
  try {
    cache = await openOpfsCache();
  } catch {
    cache = null;
  }
  for (const file of Array.from(input.files)) {
    const item = await createMediaItem(file, file.name, cache);
    show({ name: file.name, expected: '(your file)', pass: null, item });
  }
});

// ---- Q15 proxy check ----

async function countKeyFrames(blob: Blob): Promise<{ keys: number; packets: number }> {
  const { Input: In, BlobSource: Src, ALL_FORMATS: F, EncodedPacketSink } = await import('mediabunny');
  const input = new In({ source: new Src(blob), formats: F });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return { keys: 0, packets: 0 };
    const sink = new EncodedPacketSink(track);
    let keys = 0;
    let packets = 0;
    for (let p = await sink.getFirstPacket(); p; p = await sink.getNextPacket(p)) {
      packets++;
      if (p.type === 'key') keys++;
    }
    return { keys, packets };
  } finally {
    input.dispose();
  }
}

async function runProxy(): Promise<void> {
  const { generateProxy, resolveMediaSource } = await import('../../media/proxy-client');
  const { chooseSource } = await import('../../media/proxy-spec');
  const status = document.getElementById('proxy-status');
  const out = document.getElementById('proxy-results');
  const set = (t: string) => status && (status.textContent = t);
  const results: Record<string, unknown> = {};
  const checks: Record<string, boolean> = {};
  const cache = await openOpfsCache();

  set('Making a 1440x2560 clip stored landscape with a 90° flag…');
  const file = await makeClip({ name: 'big-rot90.mp4', width: 2560, height: 1440, seconds: 3, rotation: 90, colour: '#3a7bd5', codec: 'avc' });
  const item = await createMediaItem(file, 'p1', cache);
  results.source = item.info;
  await cache.remove(item.hash);
  const again = await createMediaItem(file, 'p1', cache); // re-store probe after the remove

  // Main-thread responsiveness while the worker runs: largest gap between 16 ms ticks.
  let last = performance.now();
  let maxGap = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    maxGap = Math.max(maxGap, now - last);
    last = now;
  }, 16);
  const progress: number[] = [];
  set('Generating proxy in a worker…');
  const made = await generateProxy(again, file, cache, { onProgress: (p) => progress.push(p) });
  clearInterval(timer);
  results.generate = made;
  results.progressEvents = progress.length;
  results.lastProgress = progress.at(-1);
  results.mainThreadMaxGapMs = Math.round(maxGap);
  checks.generated = made.ok;
  checks.progressReported = progress.length > 0;
  checks.mainThreadResponsive = maxGap < 250;

  if (made.ok) {
    const blob = await cache.get(again.hash, made.entry);
    if (blob) {
      const proxyItem = await createMediaItem(new File([blob], 'proxy.mp4', { type: 'video/mp4' }), 'px', null);
      const info = proxyItem.info;
      results.proxy = info;
      checks.proxySize = !!info && info.kind === 'video' && info.displayWidth === 720 && info.displayHeight === 1280;
      checks.proxyRotationBaked = !!info && info.kind === 'video' && info.rotation === 0;
      checks.proxyDuration = !!info && info.kind === 'video' && Math.abs(info.durationS - 3) < 0.1;
      checks.proxyH264 = !!info && info.kind === 'video' && info.codec === 'avc';
      const kf = await countKeyFrames(blob);
      results.keyFrames = kf;
      checks.keyFrameEveryQuarterSecond = kf.keys >= 11; // 3 s / 0.25 s = 12
    }
    const reuse = await generateProxy(again, file, cache);
    checks.reusedFromCache = reuse.ok && reuse.reused;
  }

  // One function decides proxy or original.
  checks.chooseSettingOff = chooseSource(again, 'preview', { enabled: false }).use === 'original';
  checks.chooseSettingOn = chooseSource(again, 'preview', { enabled: true }).use === 'proxy';
  const preview = await resolveMediaSource(again, file, 'preview', { enabled: true }, cache);
  const exportSrc = await resolveMediaSource(again, file, 'export', { enabled: true }, cache);
  checks.previewGetsProxy = preview.usedProxy && preview.blob !== file;
  checks.exportGetsOriginal = !exportSrc.usedProxy && exportSrc.blob === file;

  // Cancel: a longer clip, aborted after the first progress event.
  set('Testing cancel…');
  const longFile = await makeClip({ name: 'long-rot90.mp4', width: 2560, height: 1440, seconds: 8, rotation: 90, colour: '#8e44ad', codec: 'avc' });
  const longItem = await createMediaItem(longFile, 'p2', null);
  await cache.remove(longItem.hash);
  const abort = new AbortController();
  const canceled = await generateProxy(longItem, longFile, cache, { signal: abort.signal, onProgress: (p) => p > 0.05 && abort.abort() });
  results.cancel = canceled;
  checks.cancelWorks = !canceled.ok && canceled.canceled;
  const entry = chooseSource(longItem, 'preview', { enabled: true });
  checks.canceledLeavesNoProxy = entry.use === 'proxy' && !(await cache.has(longItem.hash, entry.entry));

  await cache.remove(again.hash);
  const failed = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
  set(failed.length === 0 ? `All ${Object.keys(checks).length} proxy checks passed` : `FAILED: ${failed.join(', ')}`);
  if (out) out.textContent = JSON.stringify({ checks, results }, null, 2);
  Object.assign(window, { __proxyCheck: { checks, results, failed } });
}

document.getElementById('run-proxy')?.addEventListener('click', () => void runProxy());

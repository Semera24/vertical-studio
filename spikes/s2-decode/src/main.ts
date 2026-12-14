import { ALL_FORMATS, BlobSource, Input, VideoSampleSink, type InputVideoTrack } from 'mediabunny';
import { CLIP_1080P, CLIP_4K, makeTestClip, type ClipSpec } from './make-clip';
import {
  coverPlacement,
  formatMb,
  formatMs,
  formatS2Report,
  OUT_HEIGHT,
  OUT_WIDTH,
  panFocus,
  rotatedSize,
  seededTimes,
  stats,
  type ClipInfo,
  type MemoryReading,
  type Rotation,
  type S2ReportInput,
  type ScrubResult,
  type Stats,
} from './util';

function el<T extends HTMLElement>(id: string, type: new () => T): T {
  const node = document.getElementById(id);
  if (!(node instanceof type)) throw new Error(`Missing element #${id}`);
  return node;
}

const fileInput = el('file', HTMLInputElement);
const make4kButton = el('make4k', HTMLButtonElement);
const make1080Button = el('make1080', HTMLButtonElement);
const downloadLink = el('download', HTMLAnchorElement);
const runAllButton = el('run-all', HTMLButtonElement);
const runSeekButton = el('run-seek', HTMLButtonElement);
const runSeqButton = el('run-seq', HTMLButtonElement);
const runScrubButton = el('run-scrub', HTMLButtonElement);
const statusLabel = el('status', HTMLDivElement);
const infoTable = el('info', HTMLTableElement);
const resultsTable = el('results', HTMLTableElement);
const reportBox = el('report', HTMLTextAreaElement);
const copyButton = el('copy', HTMLButtonElement);
const logBox = el('log', HTMLPreElement);
const stage = el('stage', HTMLDivElement);
const view = el('view', HTMLCanvasElement);
const focusDot = el('focus', HTMLDivElement);
const slider = el('scrub', HTMLInputElement);
const timeLabel = el('time', HTMLDivElement);

const viewCtxOrNull = view.getContext('2d');
if (!viewCtxOrNull) throw new Error('No 2D context');
const viewCtx: CanvasRenderingContext2D = viewCtxOrNull;

// ---- State ----------------------------------------------------------------

interface Loaded {
  input: Input;
  track: InputVideoTrack;
  sink: VideoSampleSink;
  info: ClipInfo;
  firstTs: number;
}

let loaded: Loaded | null = null;
let focus = { x: 0.5, y: 0.5 };
let shownTime = 0;
let downloadUrl: string | null = null;

const report: S2ReportInput = {
  userAgent: navigator.userAgent,
  hardwareConcurrency: navigator.hardwareConcurrency,
  deviceMemoryGb: numberProp(navigator, 'deviceMemory'),
  clip: null,
  openMs: null,
  firstFrameMs: null,
  seek: null,
  seekWrongFrames: null,
  sequential: null,
  scrub: null,
  memory: [],
  notes: [],
};
const memoryReadings: MemoryReading[] = [];
report.memory = memoryReadings;

// ---- Small helpers --------------------------------------------------------------

function numberProp(obj: object, key: string): number | undefined {
  const v: unknown = Reflect.get(obj, key);
  return typeof v === 'number' ? v : undefined;
}

/** performance.memory is Chromium-only and covers the JS heap only. */
function jsHeapBytes(): number | undefined {
  const mem: unknown = Reflect.get(performance, 'memory');
  return typeof mem === 'object' && mem !== null ? numberProp(mem, 'usedJSHeapSize') : undefined;
}

function recordMemory(label: string): void {
  memoryReadings.push({ label, jsHeapBytes: jsHeapBytes() });
  refreshReport();
}

/** Samples the JS heap while `work` runs and records the peak. */
async function withPeakMemory<T>(label: string, work: () => Promise<T>): Promise<T> {
  let peak = jsHeapBytes();
  const timer = setInterval(() => {
    const now = jsHeapBytes();
    if (now !== undefined && (peak === undefined || now > peak)) peak = now;
  }, 100);
  try {
    return await work();
  } finally {
    clearInterval(timer);
    memoryReadings.push({ label: `${label} (peak during)`, jsHeapBytes: peak });
    recordMemory(`${label} (after)`);
  }
}

function log(line: string): void {
  logBox.textContent += `${line}\n`;
  console.log(`[s2] ${line}`);
}

function setStatus(text: string, isError = false): void {
  statusLabel.textContent = text;
  statusLabel.className = isError ? 'error' : '';
}

function setRow(table: HTMLTableElement, label: string, value: string): void {
  for (const row of Array.from(table.rows)) {
    if (row.cells[0]?.textContent === label) {
      const cell = row.cells[1];
      if (cell) cell.textContent = value;
      return;
    }
  }
  const row = table.insertRow();
  row.insertCell().textContent = label;
  row.insertCell().textContent = value;
}

function refreshReport(): void {
  reportBox.value = formatS2Report(report);
}

function statsText(s: Stats): string {
  return `mean ${formatMs(s.mean)}, median ${formatMs(s.median)}, p95 ${formatMs(s.p95)}, max ${formatMs(s.max)}`;
}

function setControlsEnabled(enabled: boolean): void {
  for (const b of [runAllButton, runSeekButton, runSeqButton, runScrubButton]) b.disabled = !enabled || !loaded;
  slider.disabled = !enabled || !loaded;
  fileInput.disabled = !enabled;
  make4kButton.disabled = !enabled;
  make1080Button.disabled = !enabled;
}

// ---- Drawing ------------------------------------------------------------------

/** Draws a decoded frame so it covers 1080x1920, honouring container rotation and the focus point. */
function paint(frame: VideoFrame, rotation: Rotation): void {
  const disp = rotatedSize(frame.displayWidth, frame.displayHeight, rotation);
  const p = coverPlacement(disp.width, disp.height, focus.x, focus.y);
  viewCtx.save();
  viewCtx.translate(p.x + p.width / 2, p.y + p.height / 2);
  viewCtx.rotate((rotation * Math.PI) / 180);
  const w = frame.displayWidth * p.scale;
  const h = frame.displayHeight * p.scale;
  viewCtx.drawImage(frame, -w / 2, -h / 2, w, h);
  viewCtx.restore();
  placeFocusDot(disp.width, disp.height);
}

function placeFocusDot(srcW: number, srcH: number): void {
  const p = coverPlacement(srcW, srcH, focus.x, focus.y);
  const cssScale = stage.clientWidth / OUT_WIDTH;
  focusDot.style.left = `${(p.x + focus.x * p.width) * cssScale}px`;
  focusDot.style.top = `${(p.y + focus.y * p.height) * cssScale}px`;
  focusDot.style.display = 'block';
}

interface DrawResult {
  ts: number;
  dur: number;
}

/** True if the drawn sample is the frame that should be on screen at time t. */
function isRightFrame(t: number, r: DrawResult): boolean {
  const eps = 1e-6;
  return r.ts <= t + eps && (r.dur <= 0 || r.ts + r.dur > t - eps);
}

/** Decode the frame at t and draw it. Every VideoFrame and VideoSample is closed before returning. */
async function drawAt(t: number): Promise<DrawResult | null> {
  if (!loaded) return null;
  const sample = await loaded.sink.getSample(t);
  if (!sample) return null;
  try {
    const frame = sample.toVideoFrame(); // must be closed separately from the sample
    try {
      paint(frame, sample.rotation);
    } finally {
      frame.close();
    }
    shownTime = t;
    return { ts: sample.timestamp, dur: sample.duration };
  } finally {
    sample.close();
  }
}

// ---- Scrubbing: newest request wins ---------------------------------------------

interface FrameRequest {
  t: number;
  inputAt: number;
}

type DrawObserver = (req: FrameRequest, result: DrawResult | null, drawnAt: number) => void;

let pending: FrameRequest | null = null;
let drawing = false;
let skippedRequests = 0;
let drawObserver: DrawObserver | null = null;

function requestFrame(t: number): void {
  if (pending) skippedRequests++;
  pending = { t, inputAt: performance.now() };
  if (!drawing) void drawLoop();
}

async function drawLoop(): Promise<void> {
  drawing = true;
  try {
    while (pending) {
      const req = pending;
      pending = null;
      const result = await drawAt(req.t);
      drawObserver?.(req, result, performance.now());
      timeLabel.textContent = result
        ? `asked ${req.t.toFixed(3)} s, showing frame at ${result.ts.toFixed(3)} s`
        : `asked ${req.t.toFixed(3)} s, no frame`;
    }
  } catch (error) {
    setStatus(`Decode failed: ${String(error)}`, true);
    log(`decode failed: ${String(error)}`);
  } finally {
    drawing = false;
  }
}

function waitForIdle(): Promise<void> {
  return new Promise((resolve) => {
    const check = (): void => {
      if (!drawing && !pending) resolve();
      else setTimeout(check, 5);
    };
    check();
  });
}

slider.addEventListener('input', () => requestFrame(Number(slider.value)));

// ---- Focus point dragging --------------------------------------------------------

function sourceSize(): { width: number; height: number } | null {
  return loaded ? { width: loaded.info.displayWidth, height: loaded.info.displayHeight } : null;
}

// Grab-and-pan: the picture follows the pointer, which moves the focus point the other way.
let drag: { startX: number; startY: number; startFocus: { x: number; y: number } } | null = null;

function toOutputPixels(event: PointerEvent): { x: number; y: number } {
  const rect = view.getBoundingClientRect();
  return { x: ((event.clientX - rect.left) / rect.width) * OUT_WIDTH, y: ((event.clientY - rect.top) / rect.height) * OUT_HEIGHT };
}

stage.addEventListener('pointerdown', (e) => {
  if (!loaded) return;
  const at = toOutputPixels(e);
  drag = { startX: at.x, startY: at.y, startFocus: { ...focus } };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', (e) => {
  const src = sourceSize();
  if (!drag || !src) return;
  const at = toOutputPixels(e);
  focus = panFocus(drag.startFocus, at.x - drag.startX, at.y - drag.startY, src.width, src.height);
  requestFrame(shownTime);
});
const endDrag = (): void => {
  drag = null;
};
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);

// ---- Loading ----------------------------------------------------------------------

async function loadFile(file: File): Promise<void> {
  if (typeof VideoDecoder === 'undefined') {
    setStatus('This browser has no WebCodecs video decoder. Use current Chrome or Edge.', true);
    return;
  }
  loaded?.input.dispose();
  loaded = null;
  memoryReadings.length = 0;
  Object.assign(report, { clip: null, openMs: null, firstFrameMs: null, seek: null, seekWrongFrames: null, sequential: null, scrub: null });
  infoTable.replaceChildren();
  resultsTable.replaceChildren();
  recordMemory('Before loading clip');
  setStatus(`Opening ${file.name}…`);

  const started = performance.now();
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('The file has no video track.');
    const [format, codec, codecString, codedWidth, codedHeight, rotation, firstTs, duration, canDecode, packetStats] =
      await Promise.all([
        input.getFormat(),
        track.getCodec(),
        track.getCodecParameterString(),
        track.getCodedWidth(),
        track.getCodedHeight(),
        track.getRotation(),
        track.getFirstTimestamp(),
        track.computeDuration(),
        track.canDecode(),
        track.computePacketStats(120),
      ]);
    const disp = rotatedSize(codedWidth, codedHeight, rotation);
    const info: ClipInfo = {
      fileName: file.name,
      fileBytes: file.size,
      container: format.name,
      codec: codec ?? 'unknown',
      codecString: codecString ?? 'unknown',
      codedWidth,
      codedHeight,
      rotation,
      displayWidth: disp.width,
      displayHeight: disp.height,
      durationS: duration - firstTs,
      frameRate: packetStats.averagePacketRate > 0 ? packetStats.averagePacketRate : null,
      canDecode,
    };
    report.openMs = performance.now() - started;
    report.clip = info;

    setRow(infoTable, 'File', `${file.name} (${formatMb(file.size)})`);
    setRow(infoTable, 'Container', info.container);
    setRow(infoTable, 'Codec', `${info.codec} (${info.codecString})`);
    setRow(infoTable, 'Resolution', `${codedWidth}×${codedHeight}, rotation ${rotation}° → ${disp.width}×${disp.height}`);
    setRow(infoTable, 'Duration', `${info.durationS.toFixed(3)} s`);
    setRow(infoTable, 'Frame rate', info.frameRate === null ? 'unknown' : `${info.frameRate.toFixed(2)} fps (estimated)`);
    setRow(infoTable, 'Browser can decode', canDecode ? 'yes' : 'NO');

    if (!canDecode) {
      setStatus(`This browser cannot decode ${info.codecString}. On Windows, HEVC needs hardware support or the HEVC extension.`, true);
      input.dispose();
      refreshReport();
      return;
    }

    loaded = { input, track, sink: new VideoSampleSink(track), info, firstTs };
    focus = { x: 0.5, y: 0.5 };
    slider.min = String(firstTs);
    slider.max = String(duration - 0.001);
    slider.step = '0.001';
    slider.value = String(firstTs);

    const r = await drawAt(firstTs);
    report.firstFrameMs = performance.now() - started;
    setRow(infoTable, 'Open + first frame', `${formatMs(report.openMs)} + ${formatMs(report.firstFrameMs - report.openMs)}`);
    if (r) timeLabel.textContent = `showing frame at ${r.ts.toFixed(3)} s`;
    recordMemory('After loading clip');
    setStatus('Ready. Use the slider, drag the picture, or run the tests.');
    log(`loaded ${file.name}: ${info.codecString} ${codedWidth}x${codedHeight} r${rotation} ${info.durationS.toFixed(2)} s`);
  } catch (error) {
    input.dispose();
    setStatus(`Could not open the file: ${String(error)}`, true);
    log(`open failed: ${String(error)}`);
  } finally {
    setControlsEnabled(true);
    refreshReport();
  }
}

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) void runBusy(() => loadFile(file));
});

async function makeAndLoad(spec: ClipSpec): Promise<void> {
  setStatus(`Making ${spec.label}…`);
  const started = performance.now();
  const file = await makeTestClip(spec, (done, total) => setStatus(`Making ${spec.label}: frame ${done} / ${total}`));
  log(`made ${file.name} (${formatMb(file.size)}) in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = URL.createObjectURL(file);
  downloadLink.href = downloadUrl;
  downloadLink.download = file.name;
  downloadLink.textContent = `Download ${file.name}`;
  downloadLink.hidden = false;
  await loadFile(file);
}

make4kButton.addEventListener('click', () => void runBusy(() => makeAndLoad(CLIP_4K)));
make1080Button.addEventListener('click', () => void runBusy(() => makeAndLoad(CLIP_1080P)));

// ---- Tests --------------------------------------------------------------------

async function runSeekTest(): Promise<void> {
  if (!loaded) return;
  const { firstTs, info } = loaded;
  const times = seededTimes(50, info.durationS - 0.05).map((t) => t + firstTs);
  const durations: number[] = [];
  let wrong = 0;
  await withPeakMemory('Random seek', async () => {
    for (const [i, t] of times.entries()) {
      setStatus(`Random seek ${i + 1} / ${times.length}…`);
      const started = performance.now();
      const r = await drawAt(t);
      durations.push(performance.now() - started);
      if (!r || !isRightFrame(t, r)) {
        wrong++;
        log(`seek ${t.toFixed(3)}: WRONG frame ${r ? r.ts.toFixed(3) : 'none'}`);
      }
    }
  });
  report.seek = stats(durations);
  report.seekWrongFrames = wrong;
  setRow(resultsTable, 'Random seek ×50', statsText(report.seek));
  setRow(resultsTable, 'Random seek wrong frames', `${wrong} of ${times.length}`);
  log(`seek: ${statsText(report.seek)}, wrong ${wrong}`);
}

async function runSequentialTest(): Promise<void> {
  if (!loaded) return;
  const { sink, firstTs } = loaded;
  let frames = 0;
  const started = performance.now();
  await withPeakMemory('Sequential decode', async () => {
    while (performance.now() - started < 5000) {
      for await (const sample of sink.samples(firstTs)) {
        try {
          const frame = sample.toVideoFrame();
          try {
            paint(frame, sample.rotation);
          } finally {
            frame.close();
          }
        } finally {
          sample.close();
        }
        frames++;
        if (frames % 15 === 0) setStatus(`Sequential decode: ${frames} frames…`);
        if (performance.now() - started >= 5000) break; // ends the iterator, which stops its decoder
      }
    }
  });
  const seconds = (performance.now() - started) / 1000;
  report.sequential = { frames, seconds, fps: frames / seconds };
  setRow(resultsTable, 'Sequential decode', `${frames} frames in ${seconds.toFixed(2)} s = ${report.sequential.fps.toFixed(1)} fps`);
  log(`sequential: ${report.sequential.fps.toFixed(1)} fps`);
}

/** Moves the slider the way a fast hand does: an input event every 16 ms, sweeping forward then back. */
async function runScrubTest(): Promise<void> {
  if (!loaded) return;
  const { firstTs, info } = loaded;
  const inputs = 120;
  const positions: number[] = [];
  for (let i = 0; i < inputs; i++) {
    const p = i < 80 ? 0.05 + 0.85 * (i / 79) : 0.9 - 0.6 * ((i - 80) / 39);
    positions.push(firstTs + p * info.durationS);
  }

  const latencies: number[] = [];
  let draws = 0;
  let wrong = 0;
  const lastDraw: { value: { req: FrameRequest; at: number } | null } = { value: null };
  skippedRequests = 0;
  drawObserver = (req, result, drawnAt) => {
    draws++;
    latencies.push(drawnAt - req.inputAt);
    if (!result || !isRightFrame(req.t, result)) wrong++;
    lastDraw.value = { req, at: drawnAt };
  };

  let lastInputAt = 0;
  let lastT = 0;
  await withPeakMemory('Fast scrub', async () => {
    for (const t of positions) {
      slider.value = String(t);
      slider.dispatchEvent(new Event('input')); // same path as a real drag
      lastInputAt = performance.now();
      lastT = Number(slider.value); // the slider rounds to its step, so read back what it holds
      await new Promise((r) => setTimeout(r, 16));
    }
    await waitForIdle();
  });
  drawObserver = null;

  const finalDraw = lastDraw.value;
  const result: ScrubResult = {
    inputs,
    draws,
    skipped: skippedRequests,
    latency: stats(latencies),
    wrongFrames: wrong,
    settleMs: finalDraw ? finalDraw.at - lastInputAt : 0,
    finalMatches: finalDraw !== null && finalDraw.req.t === lastT,
  };
  report.scrub = result;
  setRow(resultsTable, 'Fast scrub', `${inputs} inputs → ${draws} frames drawn, ${result.skipped} skipped`);
  setRow(resultsTable, 'Fast scrub latency', statsText(result.latency));
  setRow(resultsTable, 'Fast scrub settle', `${formatMs(result.settleMs)}, final frame matches slider: ${result.finalMatches ? 'yes' : 'NO'}`);
  setRow(resultsTable, 'Fast scrub wrong frames', String(wrong));
  log(`scrub: ${draws}/${inputs} drawn, latency ${statsText(result.latency)}, settle ${formatMs(result.settleMs)}`);
}

async function runBusy(work: () => Promise<void>): Promise<void> {
  setControlsEnabled(false);
  try {
    await work();
  } catch (error) {
    setStatus(`Failed: ${String(error)}`, true);
    log(`failed: ${String(error)}`);
  } finally {
    setControlsEnabled(true);
    refreshReport();
  }
}

function finished(): void {
  setStatus('Done.');
}

runSeekButton.addEventListener('click', () => void runBusy(async () => (await runSeekTest(), finished())));
runSeqButton.addEventListener('click', () => void runBusy(async () => (await runSequentialTest(), finished())));
runScrubButton.addEventListener('click', () => void runBusy(async () => (await runScrubTest(), finished())));
runAllButton.addEventListener('click', () =>
  void runBusy(async () => {
    await runSeekTest();
    await runSequentialTest();
    await runScrubTest();
    finished();
  }),
);

copyButton.addEventListener('click', async () => {
  refreshReport();
  try {
    await navigator.clipboard.writeText(reportBox.value);
    copyButton.textContent = 'Copied';
  } catch {
    reportBox.select();
    copyButton.textContent = 'Selected: press Ctrl+C or Cmd+C';
  }
  setTimeout(() => {
    copyButton.textContent = 'Copy report';
  }, 2000);
});

// ---- Start ---------------------------------------------------------------------

if (typeof VideoDecoder === 'undefined') {
  setStatus('This browser has no WebCodecs video decoder. Use current Chrome or Edge.', true);
  setControlsEnabled(false);
} else {
  viewCtx.fillStyle = '#111';
  viewCtx.fillRect(0, 0, OUT_WIDTH, OUT_HEIGHT);
  setControlsEnabled(true);
}
refreshReport();

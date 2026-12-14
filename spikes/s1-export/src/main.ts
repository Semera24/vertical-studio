import {
  BufferTarget,
  EncodedPacket,
  EncodedVideoPacketSource,
  Mp4OutputFormat,
  Output,
} from 'mediabunny';
import { renderScene, SCENE_DURATION_S, SCENE_HEIGHT, SCENE_WIDTH } from './scene';
import {
  ACCELERATION_ORDER,
  BITRATE,
  encoderCandidates,
  exportFileName,
  formatBytes,
  formatReport,
  FPS,
  frameDurationUs,
  frameTimestampUs,
  KEYFRAME_EVERY_FRAMES,
  type BenchmarkRow,
  type EncoderCandidate,
  type ExportSummary,
  type HardwareAcceleration,
  type ProbeResult,
} from './util';

function el<T extends HTMLElement>(id: string, type: new () => T): T {
  const node = document.getElementById(id);
  if (!(node instanceof type)) throw new Error(`Missing element #${id}`);
  return node;
}

const pickButton = el('pick', HTMLButtonElement);
const exportButton = el('export', HTMLButtonElement);
const benchButton = el('bench', HTMLButtonElement);
const copyButton = el('copy', HTMLButtonElement);
const folderLabel = el('folder', HTMLDivElement);
const statusLabel = el('status', HTMLDivElement);
const resultsTable = el('results', HTMLTableElement);
const benchTable = el('bench-table', HTMLTableElement);
const reportBox = el('report', HTMLTextAreaElement);
const logBox = el('log', HTMLPreElement);
const previewCanvas = el('preview', HTMLCanvasElement);
const player = el('player', HTMLVideoElement);
const previewCtx = previewCanvas.getContext('2d');

const TOTAL_FRAMES = Math.round(SCENE_DURATION_S * FPS);

// ---- Page state ----------------------------------------------------------

let outputFolder: FileSystemDirectoryHandle | null = null;
let probes: ProbeResult[] = [];
let exportSummary: ExportSummary | null = null;
let benchmark: BenchmarkRow[] = [];
let playerUrl: string | null = null;

function log(line: string): void {
  logBox.textContent += `${line}\n`;
  console.log(`[s1] ${line}`);
}

function setStatus(text: string, isError = false): void {
  statusLabel.textContent = text;
  statusLabel.className = isError ? 'error' : '';
}

function addResult(label: string, value: string): void {
  const row = resultsTable.insertRow();
  row.insertCell().textContent = label;
  row.insertCell().textContent = value;
}

function deviceMemoryGb(): number | undefined {
  // navigator.deviceMemory is Chromium-only and not in TypeScript's DOM types.
  const value: unknown = Reflect.get(navigator, 'deviceMemory');
  return typeof value === 'number' ? value : undefined;
}

function refreshReport(): void {
  reportBox.value = formatReport({
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemoryGb: deviceMemoryGb(),
    probes,
    exportSummary,
    benchmark,
  });
}

function setBusy(busy: boolean): void {
  pickButton.disabled = busy || typeof window.showDirectoryPicker !== 'function';
  benchButton.disabled = busy;
  exportButton.disabled = busy || !outputFolder;
}

// ---- Feature detection --------------------------------------------------

function checkEncoderSupport(): string | null {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return 'This browser has no WebCodecs video encoder. Use current Chrome or Edge.';
  }
  if (typeof OffscreenCanvas === 'undefined') {
    return 'This browser has no OffscreenCanvas. Use current Chrome or Edge.';
  }
  return null;
}

function configFor(codec: string, hardwareAcceleration: HardwareAcceleration): VideoEncoderConfig {
  return {
    codec,
    width: SCENE_WIDTH,
    height: SCENE_HEIGHT,
    bitrate: BITRATE,
    bitrateMode: 'variable',
    framerate: FPS,
    hardwareAcceleration,
    latencyMode: 'quality',
    avc: { format: 'avc' }, // length-prefixed NAL units + avcC description, as MP4 needs
  };
}

async function isSupported(config: VideoEncoderConfig): Promise<boolean | string> {
  try {
    const result = await VideoEncoder.isConfigSupported(config);
    return result.supported === true;
  } catch (error) {
    return String(error);
  }
}

/** Probes every candidate once per page load and logs each result. */
async function ensureProbed(): Promise<void> {
  if (probes.length > 0) return;
  for (const candidate of encoderCandidates()) {
    const supported = await isSupported(configFor(candidate.codec, candidate.hardwareAcceleration));
    probes.push({ candidate, supported });
    const text = supported === true ? 'SUPPORTED' : supported === false ? 'not supported' : `threw ${supported}`;
    log(`probe ${candidate.codec} (${candidate.label}) hardwareAcceleration=${candidate.hardwareAcceleration}: ${text}`);
  }
  refreshReport();
}

// ---- Encoding (shared by export and benchmark) ----------------------------

interface EncodeResult {
  buffer: ArrayBuffer;
  encodeMs: number;
  decoderCodec: string;
}

/** Renders the 150-frame scene, encodes it with `config` and muxes an MP4 in memory. */
async function encodeScene(config: VideoEncoderConfig, label: string): Promise<EncodeResult> {
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }), // moov at the front, for phone playback
    target: new BufferTarget(),
  });
  const videoSource = new EncodedVideoPacketSource('avc');
  output.addVideoTrack(videoSource, { frameRate: FPS });
  await output.start();

  // The encoder callback cannot be awaited, so packets are chained in order.
  let writeChain: Promise<void> = Promise.resolve();
  let encoderError: unknown = null;
  let decoderCodec = '(none reported)';
  let sentDecoderConfig = false;

  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const packet = EncodedPacket.fromEncodedChunk(chunk);
      let packetMeta: EncodedVideoChunkMetadata | undefined;
      if (!sentDecoderConfig && meta?.decoderConfig) {
        packetMeta = meta;
        sentDecoderConfig = true;
        decoderCodec = meta.decoderConfig.codec;
      }
      writeChain = writeChain.then(() => videoSource.add(packet, packetMeta));
    },
    error: (error) => {
      encoderError = error;
    },
  });

  const canvas = new OffscreenCanvas(SCENE_WIDTH, SCENE_HEIGHT);
  const ctx = canvas.getContext('2d');
  const started = performance.now();
  try {
    if (!ctx) throw new Error('Could not create a 2D context on OffscreenCanvas.');
    encoder.configure(config);

    for (let i = 0; i < TOTAL_FRAMES; i++) {
      if (encoderError) throw encoderError;

      // Keep the encoder queue short so memory stays flat.
      while (encoder.encodeQueueSize > 4) {
        await new Promise<void>((resolve) => encoder.addEventListener('dequeue', () => resolve(), { once: true }));
      }

      renderScene(ctx, i / FPS);
      const frame = new VideoFrame(canvas, {
        timestamp: frameTimestampUs(i),
        duration: frameDurationUs(i),
      });
      try {
        encoder.encode(frame, { keyFrame: i % KEYFRAME_EVERY_FRAMES === 0 });
      } finally {
        frame.close();
      }

      if (i % 10 === 0 && previewCtx) {
        previewCtx.drawImage(canvas, 0, 0, previewCanvas.width, previewCanvas.height);
      }
      setStatus(`${label}: frame ${i + 1} / ${TOTAL_FRAMES}…`);
    }

    await encoder.flush();
    if (encoderError) throw encoderError;
    await writeChain;
    videoSource.close();
    await output.finalize();
  } catch (error) {
    await output.cancel();
    throw error;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  const encodeMs = performance.now() - started;

  const buffer = output.target.buffer;
  if (!buffer) throw new Error('Mediabunny returned no data.');
  return { buffer, encodeMs, decoderCodec };
}

// ---- Main export ---------------------------------------------------------

function showInPlayer(buffer: ArrayBuffer): void {
  if (playerUrl) URL.revokeObjectURL(playerUrl);
  playerUrl = URL.createObjectURL(new Blob([buffer], { type: 'video/mp4' }));
  player.src = playerUrl;
}

async function runExport(folder: FileSystemDirectoryHandle): Promise<void> {
  resultsTable.replaceChildren();
  log(`user agent: ${navigator.userAgent}`);

  setStatus('Probing encoder support…');
  await ensureProbed();
  const chosen = probes.find((p) => p.supported === true);
  if (!chosen) {
    setStatus('No H.264 High profile encoder is available in this browser at 1080x1920. Export cannot run.', true);
    return;
  }
  const candidate: EncoderCandidate = chosen.candidate;
  log(`export using ${candidate.codec} with hardwareAcceleration=${candidate.hardwareAcceleration}`);

  const started = performance.now();
  let result: EncodeResult;
  try {
    result = await encodeScene(configFor(candidate.codec, candidate.hardwareAcceleration), 'Exporting');
  } catch (error) {
    setStatus(`Export failed: ${String(error)}`, true);
    log(`export failed: ${String(error)}`);
    return;
  }

  setStatus('Saving to the chosen folder…');
  const fileName = exportFileName(new Date());
  try {
    const fileHandle = await folder.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(result.buffer);
    await writable.close();
  } catch (error) {
    setStatus(`Could not save the file: ${String(error)}`, true);
    return;
  }
  const totalMs = performance.now() - started;
  const bytes = result.buffer.byteLength;

  showInPlayer(result.buffer);
  exportSummary = { candidate, decoderCodec: result.decoderCodec, encodeMs: result.encodeMs, totalMs, bytes };
  refreshReport();

  setStatus('Done.');
  addResult('File', `${folder.name} › ${fileName}`);
  addResult('File size', `${formatBytes(bytes)} (${bytes} bytes)`);
  addResult('Encode + mux time', `${(result.encodeMs / 1000).toFixed(2)} s`);
  addResult('Total incl. save', `${(totalMs / 1000).toFixed(2)} s`);
  addResult('Speed', `${((SCENE_DURATION_S * 1000) / result.encodeMs).toFixed(2)}× real time`);
  addResult('Frames', `${TOTAL_FRAMES} at ${FPS} fps, ${SCENE_WIDTH}×${SCENE_HEIGHT}`);
  addResult('Codec requested', `${candidate.codec} (${candidate.label})`);
  addResult('Codec reported', result.decoderCodec);
  addResult('hardwareAcceleration', candidate.hardwareAcceleration);
  addResult('Bitrate', `${BITRATE / 1_000_000} Mbps, variable`);
  addResult('Key frame every', `${KEYFRAME_EVERY_FRAMES} frames`);
  log(`done: ${formatBytes(bytes)} in ${(result.encodeMs / 1000).toFixed(2)} s`);
}

// ---- Benchmark -----------------------------------------------------------

function renderBenchmarkTable(): void {
  const body = benchTable.tBodies[0];
  if (!body) return;
  body.replaceChildren();
  for (const row of benchmark) {
    const tr = body.insertRow();
    tr.insertCell().textContent = row.hardwareAcceleration;
    if (typeof row.result === 'string') {
      tr.insertCell().textContent = row.result;
      tr.insertCell().textContent = '-';
      tr.insertCell().textContent = '-';
      tr.insertCell().textContent = '-';
    } else {
      tr.insertCell().textContent = 'yes';
      tr.insertCell().textContent = `${(row.result.encodeMs / 1000).toFixed(2)} s`;
      tr.insertCell().textContent = formatBytes(row.result.bytes);
      tr.insertCell().textContent = row.result.decoderCodec;
    }
  }
}

async function runBenchmark(): Promise<void> {
  await ensureProbed();
  // Same codec as the main export would pick, so the numbers are comparable.
  const codec = probes.find((p) => p.supported === true)?.candidate.codec ?? encoderCandidates()[0]?.codec ?? 'avc1.640028';
  benchmark = [];
  renderBenchmarkTable();
  log(`benchmark: ${codec}, ${TOTAL_FRAMES} frames per setting`);

  for (const hardwareAcceleration of ACCELERATION_ORDER) {
    const config = configFor(codec, hardwareAcceleration);
    const supported = await isSupported(config);
    let result: BenchmarkRow['result'];
    if (supported !== true) {
      result = supported === false ? 'not supported' : `probe error: ${supported}`;
    } else {
      try {
        const r = await encodeScene(config, `Benchmark ${hardwareAcceleration}`);
        result = { encodeMs: r.encodeMs, bytes: r.buffer.byteLength, decoderCodec: r.decoderCodec };
      } catch (error) {
        result = `failed: ${String(error)}`;
      }
    }
    benchmark.push({ hardwareAcceleration, codec, result });
    log(`benchmark ${hardwareAcceleration}: ${typeof result === 'string' ? result : `${(result.encodeMs / 1000).toFixed(2)} s, ${formatBytes(result.bytes)}`}`);
    renderBenchmarkTable();
    refreshReport();
  }
  setStatus('Benchmark done.');
}

// ---- Wiring --------------------------------------------------------------

refreshReport();
const unsupported = checkEncoderSupport();
if (unsupported) {
  setStatus(unsupported, true);
  pickButton.disabled = true;
  benchButton.disabled = true;
} else {
  if (typeof window.showDirectoryPicker !== 'function') {
    // The benchmark still works without a folder; only saving needs the picker.
    setStatus('This browser cannot save to a chosen folder (File System Access API). Use current Chrome or Edge.', true);
    pickButton.disabled = true;
  }
  if (previewCtx) {
    // Show frame 0 so the page is not blank.
    const still = new OffscreenCanvas(SCENE_WIDTH, SCENE_HEIGHT);
    const stillCtx = still.getContext('2d');
    if (stillCtx) {
      renderScene(stillCtx, 0);
      previewCtx.drawImage(still, 0, 0, previewCanvas.width, previewCanvas.height);
    }
  }
}

pickButton.addEventListener('click', async () => {
  const picker = window.showDirectoryPicker;
  if (!picker) return;
  try {
    outputFolder = await picker({ id: 's1-export', mode: 'readwrite' });
    folderLabel.textContent = `Output folder: ${outputFolder.name}`;
    exportButton.disabled = false;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return; // user cancelled
    setStatus(`Could not open the folder: ${String(error)}`, true);
  }
});

exportButton.addEventListener('click', async () => {
  if (!outputFolder) return;
  setBusy(true);
  try {
    await runExport(outputFolder);
  } finally {
    setBusy(false);
  }
});

benchButton.addEventListener('click', async () => {
  setBusy(true);
  try {
    await runBenchmark();
  } catch (error) {
    setStatus(`Benchmark failed: ${String(error)}`, true);
  } finally {
    setBusy(false);
  }
});

copyButton.addEventListener('click', async () => {
  refreshReport();
  try {
    await navigator.clipboard.writeText(reportBox.value);
    copyButton.textContent = 'Copied';
  } catch {
    // Clipboard can be blocked; fall back to selecting the text for Ctrl+C / Cmd+C.
    reportBox.select();
    copyButton.textContent = 'Selected: press Ctrl+C or Cmd+C';
  }
  setTimeout(() => {
    copyButton.textContent = 'Copy report';
  }, 2000);
});

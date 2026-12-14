import {
  BufferTarget,
  EncodedPacket,
  EncodedVideoPacketSource,
  Mp4OutputFormat,
  Output,
} from 'mediabunny';
import { renderScene, SCENE_DURATION_S, SCENE_HEIGHT, SCENE_WIDTH } from './scene';
import {
  BITRATE,
  encoderCandidates,
  exportFileName,
  formatBytes,
  FPS,
  frameDurationUs,
  frameTimestampUs,
  KEYFRAME_EVERY_FRAMES,
  type EncoderCandidate,
} from './util';

function el<T extends HTMLElement>(id: string, type: new () => T): T {
  const node = document.getElementById(id);
  if (!(node instanceof type)) throw new Error(`Missing element #${id}`);
  return node;
}

const pickButton = el('pick', HTMLButtonElement);
const exportButton = el('export', HTMLButtonElement);
const folderLabel = el('folder', HTMLDivElement);
const statusLabel = el('status', HTMLDivElement);
const resultsTable = el('results', HTMLTableElement);
const logBox = el('log', HTMLPreElement);
const previewCanvas = el('preview', HTMLCanvasElement);
const previewCtx = previewCanvas.getContext('2d');

let outputFolder: FileSystemDirectoryHandle | null = null;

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

// ---- Feature detection --------------------------------------------------

function checkBrowserSupport(): string | null {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return 'This browser has no WebCodecs video encoder. Use current Chrome or Edge.';
  }
  if (typeof OffscreenCanvas === 'undefined') {
    return 'This browser has no OffscreenCanvas. Use current Chrome or Edge.';
  }
  if (typeof window.showDirectoryPicker !== 'function') {
    return 'This browser cannot save to a chosen folder (File System Access API). Use current Chrome or Edge.';
  }
  return null;
}

function configFor(candidate: EncoderCandidate): VideoEncoderConfig {
  return {
    codec: candidate.codec,
    width: SCENE_WIDTH,
    height: SCENE_HEIGHT,
    bitrate: BITRATE,
    bitrateMode: 'variable',
    framerate: FPS,
    hardwareAcceleration: candidate.hardwareAcceleration,
    latencyMode: 'quality',
    avc: { format: 'avc' }, // length-prefixed NAL units + avcC description, as MP4 needs
  };
}

/** Probes every candidate, logs each result, returns the first supported one. */
async function probeEncoder(): Promise<{ candidate: EncoderCandidate; config: VideoEncoderConfig } | null> {
  let chosen: { candidate: EncoderCandidate; config: VideoEncoderConfig } | null = null;
  for (const candidate of encoderCandidates()) {
    const config = configFor(candidate);
    let supported = false;
    try {
      const result = await VideoEncoder.isConfigSupported(config);
      supported = result.supported === true;
    } catch (error) {
      log(`probe ${candidate.codec} ${candidate.hardwareAcceleration}: threw ${String(error)}`);
      continue;
    }
    log(`probe ${candidate.codec} (${candidate.label}) hardwareAcceleration=${candidate.hardwareAcceleration}: ${supported ? 'SUPPORTED' : 'not supported'}`);
    if (supported && !chosen) chosen = { candidate, config };
  }
  return chosen;
}

// ---- Export --------------------------------------------------------------

async function runExport(folder: FileSystemDirectoryHandle): Promise<void> {
  resultsTable.replaceChildren();
  logBox.textContent = '';
  log(`user agent: ${navigator.userAgent}`);

  setStatus('Probing encoder support…');
  const probe = await probeEncoder();
  if (!probe) {
    setStatus('No H.264 High profile encoder is available in this browser at 1080x1920. Export cannot run.', true);
    return;
  }
  const { candidate, config } = probe;
  log(`using ${candidate.codec} with hardwareAcceleration=${candidate.hardwareAcceleration}`);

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

  const totalFrames = Math.round(SCENE_DURATION_S * FPS);
  const canvas = new OffscreenCanvas(SCENE_WIDTH, SCENE_HEIGHT);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    setStatus('Could not create a 2D context on OffscreenCanvas.', true);
    await output.cancel();
    return;
  }

  const started = performance.now();
  try {
    encoder.configure(config);

    for (let i = 0; i < totalFrames; i++) {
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
      setStatus(`Encoding frame ${i + 1} / ${totalFrames}…`);
    }

    await encoder.flush();
    if (encoderError) throw encoderError;
    await writeChain;
    videoSource.close();
    await output.finalize();
  } catch (error) {
    if (encoder.state !== 'closed') encoder.close();
    await output.cancel();
    setStatus(`Export failed: ${String(error)}`, true);
    log(`export failed: ${String(error)}`);
    return;
  }
  if (encoder.state !== 'closed') encoder.close();
  const encodeMs = performance.now() - started;

  const buffer = output.target.buffer;
  if (!buffer) {
    setStatus('Mediabunny returned no data.', true);
    return;
  }

  setStatus('Saving to the chosen folder…');
  const fileName = exportFileName(new Date());
  try {
    const fileHandle = await folder.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(buffer);
    await writable.close();
  } catch (error) {
    setStatus(`Could not save the file: ${String(error)}`, true);
    return;
  }
  const totalMs = performance.now() - started;

  setStatus('Done.');
  addResult('File', `${folder.name} › ${fileName}`);
  addResult('File size', `${formatBytes(buffer.byteLength)} (${buffer.byteLength} bytes)`);
  addResult('Encode + mux time', `${(encodeMs / 1000).toFixed(2)} s`);
  addResult('Total incl. save', `${(totalMs / 1000).toFixed(2)} s`);
  addResult('Speed', `${((SCENE_DURATION_S * 1000) / encodeMs).toFixed(2)}× real time`);
  addResult('Frames', `${totalFrames} at ${FPS} fps, ${SCENE_WIDTH}×${SCENE_HEIGHT}`);
  addResult('Codec requested', `${candidate.codec} (${candidate.label})`);
  addResult('Codec reported', decoderCodec);
  addResult('hardwareAcceleration', candidate.hardwareAcceleration);
  addResult('Bitrate', `${BITRATE / 1_000_000} Mbps, variable`);
  addResult('Key frame every', `${KEYFRAME_EVERY_FRAMES} frames`);
  log(`done: ${formatBytes(buffer.byteLength)} in ${(encodeMs / 1000).toFixed(2)} s`);
}

// ---- Wiring --------------------------------------------------------------

const unsupported = checkBrowserSupport();
if (unsupported) {
  setStatus(unsupported, true);
  pickButton.disabled = true;
} else if (previewCtx) {
  // Show frame 0 so the page is not blank.
  const still = new OffscreenCanvas(SCENE_WIDTH, SCENE_HEIGHT);
  const stillCtx = still.getContext('2d');
  if (stillCtx) {
    renderScene(stillCtx, 0);
    previewCtx.drawImage(still, 0, 0, previewCanvas.width, previewCanvas.height);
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
  exportButton.disabled = true;
  pickButton.disabled = true;
  try {
    await runExport(outputFolder);
  } finally {
    exportButton.disabled = false;
    pickButton.disabled = false;
  }
});

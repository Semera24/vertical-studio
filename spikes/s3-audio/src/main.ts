import {
  ALL_FORMATS,
  AudioBufferSink,
  BlobSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedVideoPacketSource,
  Input,
  Mp4OutputFormat,
  Output,
  VideoSampleSink,
} from 'mediabunny';
import { AAC_CONFIG, encodeAudioBuffer, probeAudioConfig, writeAudioPackets } from '../../../src/export/audio-encode';
import { encodeFrames, h264Config, probeVideoConfig } from '../../../src/export/video-encode';
import { DEFAULT_DUCKING, duckingCurveForVoice } from '../../../src/media/audio-ducking';
import { peakDbfs, rmsDbfs } from '../../../src/media/audio-levels';
// The S1 scene and encoder settings, reused by import.
import { renderScene, SCENE_HEIGHT, SCENE_WIDTH } from '../../s1-export/src/scene';
import { BITRATE, encoderCandidates, FPS, KEYFRAME_EVERY_FRAMES } from '../../s1-export/src/util';
import { formatS3Report, type LevelRow, type S3ExportResult, type S3SyncResult } from './report';
import {
  addClick,
  exportDurationS,
  findClickTime,
  frameAt,
  makeTestMusic,
  makeTestVoice,
  meanLuma,
  pickFlashFrame,
  SAMPLE_RATE,
  SYNC_TIME_S,
  TEST_DURATION_S,
  type FrameLuma,
} from './util';

function el<T extends HTMLElement>(id: string, type: new () => T): T {
  const node = document.getElementById(id);
  if (!(node instanceof type)) throw new Error(`Missing element #${id}`);
  return node;
}

const aacLabel = el('aac', HTMLDivElement);
const voiceInput = el('voice-file', HTMLInputElement);
const musicInput = el('music-file', HTMLInputElement);
const exportButton = el('export', HTMLButtonElement);
const saveLink = el('save', HTMLAnchorElement);
const statusLabel = el('status', HTMLDivElement);
const resultsTable = el('results', HTMLTableElement);
const reportBox = el('report', HTMLTextAreaElement);
const copyButton = el('copy', HTMLButtonElement);
const logBox = el('log', HTMLPreElement);
const player = el('player', HTMLVideoElement);

const FLASH_FRAME = frameAt(SYNC_TIME_S, FPS); // 30

// ---- Page state ----------------------------------------------------------

let aacSupported: boolean | string | null = null;
let exportResult: S3ExportResult | null = null;
let sync: S3SyncResult | null = null;
let levels: LevelRow[] = [];
let playerUrl: string | null = null;

function log(line: string): void {
  logBox.textContent += `${line}\n`;
  console.log(`[s3] ${line}`);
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

function refreshReport(): void {
  reportBox.value = formatS3Report({
    userAgent: navigator.userAgent,
    aacConfigText: JSON.stringify(AAC_CONFIG),
    aacSupported,
    ducking: DEFAULT_DUCKING,
    exportResult,
    sync,
    levels,
  });
}

function selectedMode(): 'test' | 'files' {
  const checked = document.querySelector<HTMLInputElement>('input[name="mode"]:checked');
  return checked?.value === 'files' ? 'files' : 'test';
}

// ---- Sources ---------------------------------------------------------------

interface Sources {
  voice: AudioBuffer;
  music: AudioBuffer;
  voiceName: string;
  musicName: string;
  durationS: number;
}

function bufferFrom(channels: readonly Float32Array[]): AudioBuffer {
  const length = channels[0]?.length ?? 0;
  const buffer = new AudioBuffer({ length, numberOfChannels: channels.length, sampleRate: SAMPLE_RATE });
  channels.forEach((data, c) => buffer.copyToChannel(new Float32Array(data), c));
  return buffer;
}

/** decodeAudioData on a 48 kHz context resamples to 48 kHz. */
async function decodeFile(file: File): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  return ctx.decodeAudioData(await file.arrayBuffer());
}

async function loadSources(mode: 'test' | 'files'): Promise<Sources> {
  if (mode === 'test') {
    return {
      voice: bufferFrom([makeTestVoice(SAMPLE_RATE, TEST_DURATION_S)]),
      music: bufferFrom(makeTestMusic(SAMPLE_RATE, TEST_DURATION_S)),
      voiceName: 'generated (160 Hz buzz bursts 1.5–2.5 s and 3.0–4.2 s)',
      musicName: 'generated (A-minor chord)',
      durationS: TEST_DURATION_S,
    };
  }
  const voiceFile = voiceInput.files?.[0];
  const musicFile = musicInput.files?.[0];
  if (!voiceFile || !musicFile) throw new Error('Choose a voice file and a music file first.');
  const [voice, music] = await Promise.all([decodeFile(voiceFile), decodeFile(musicFile)]);
  log(`voice ${voiceFile.name}: ${voice.duration.toFixed(2)} s, ${voice.numberOfChannels} ch`);
  log(`music ${musicFile.name}: ${music.duration.toFixed(2)} s, ${music.numberOfChannels} ch`);
  return {
    voice,
    music,
    voiceName: `${voiceFile.name} (${voice.duration.toFixed(2)} s)`,
    musicName: `${musicFile.name} (${music.duration.toFixed(2)} s)`,
    durationS: exportDurationS(voice.duration),
  };
}

function channelsOf(buffer: AudioBuffer): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
}

// ---- Mix ------------------------------------------------------------------

interface MixResult {
  mix: AudioBuffer;
  duckMinDb: number;
  voiceFraction: number;
}

async function mixSources(src: Sources, withClick: boolean): Promise<MixResult> {
  const length = Math.round(src.durationS * SAMPLE_RATE);
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length, sampleRate: SAMPLE_RATE });

  // Mono voice is up-mixed to both channels by the destination ("speakers" interpretation).
  const voice = new AudioBufferSourceNode(ctx, { buffer: src.voice });
  voice.connect(ctx.destination);

  const curve = duckingCurveForVoice(channelsOf(src.voice), SAMPLE_RATE, src.durationS, DEFAULT_DUCKING);
  const music = new AudioBufferSourceNode(ctx, { buffer: src.music });
  const gain = new GainNode(ctx, { gain: curve.gain[0] ?? 1 });
  // setValueCurveAtTime interpolates linearly between the 5 ms points.
  gain.gain.setValueCurveAtTime(curve.gain, 0, ((curve.gain.length - 1) * curve.stepMs) / 1000);
  music.connect(gain).connect(ctx.destination);

  voice.start(0);
  music.start(0);
  const mix = await ctx.startRendering();
  if (withClick) {
    for (const data of channelsOf(mix)) addClick(data, SAMPLE_RATE, SYNC_TIME_S);
  }
  let duckMinDb = 0;
  for (const v of curve.db) duckMinDb = Math.min(duckMinDb, v);
  return { mix, duckMinDb, voiceFraction: curve.voiceFraction };
}

// ---- Export ----------------------------------------------------------------

async function pickVideoConfig(): Promise<VideoEncoderConfig> {
  for (const c of encoderCandidates()) {
    const config = h264Config(c.codec, SCENE_WIDTH, SCENE_HEIGHT, FPS, BITRATE, c.hardwareAcceleration);
    if ((await probeVideoConfig(config)) === true) {
      log(`video: ${c.codec} hardwareAcceleration=${c.hardwareAcceleration}`);
      return config;
    }
  }
  throw new Error('No H.264 High profile encoder is available at 1080x1920.');
}

/** The S1 scene, except frame 30 (t = 1.000 s) is solid white. */
function renderFrame(ctx: OffscreenCanvasRenderingContext2D, i: number): void {
  if (i === FLASH_FRAME) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, SCENE_WIDTH, SCENE_HEIGHT);
    return;
  }
  renderScene(ctx, i / FPS);
}

async function runExport(): Promise<void> {
  const mode = selectedMode();
  resultsTable.replaceChildren();
  sync = null;
  const started = performance.now();

  setStatus('Loading sources…');
  const src = await loadSources(mode);

  setStatus('Mixing…');
  const mixStarted = performance.now();
  const { mix, duckMinDb, voiceFraction } = await mixSources(src, mode === 'test');
  const mixMs = performance.now() - mixStarted;
  levels = [
    { name: 'Voice', peakDb: peakDbfs(channelsOf(src.voice)), rmsDb: rmsDbfs(channelsOf(src.voice)) },
    { name: 'Music (before ducking)', peakDb: peakDbfs(channelsOf(src.music)), rmsDb: rmsDbfs(channelsOf(src.music)) },
    { name: mode === 'test' ? 'Mix (incl. click)' : 'Mix', peakDb: peakDbfs(channelsOf(mix)), rmsDb: rmsDbfs(channelsOf(mix)) },
  ];

  setStatus('Encoding AAC…');
  const audioStarted = performance.now();
  const audio = await encodeAudioBuffer(mix, AAC_CONFIG);
  const audioEncodeMs = performance.now() - audioStarted;
  log(`audio: ${audio.packets.length} packets, codec ${audio.decoderCodec}, first packet at ${audio.packets[0]?.timestamp ?? 'n/a'} s`);

  const videoConfig = await pickVideoConfig();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  });
  const videoSource = new EncodedVideoPacketSource('avc');
  const audioSource = new EncodedAudioPacketSource('aac');
  output.addVideoTrack(videoSource, { frameRate: FPS });
  output.addAudioTrack(audioSource);
  await output.start();

  const totalFrames = Math.round(src.durationS * FPS);
  let videoCodec = '';
  try {
    // Feed both tracks at once so the muxer can interleave them.
    await Promise.all([
      (async () => {
        await writeAudioPackets(audioSource, audio);
        audioSource.close();
      })(),
      (async () => {
        const r = await encodeFrames({
          source: videoSource,
          config: videoConfig,
          fps: FPS,
          totalFrames,
          keyFrameEvery: KEYFRAME_EVERY_FRAMES,
          render: renderFrame,
          onFrame: (i) => {
            if (i % 15 === 0) setStatus(`Encoding video: frame ${i + 1} / ${totalFrames}…`);
          },
        });
        videoCodec = r.decoderCodec;
        videoSource.close();
      })(),
    ]);
    await output.finalize();
  } catch (error) {
    await output.cancel();
    throw error;
  }
  const buffer = output.target.buffer;
  if (!buffer) throw new Error('Mediabunny returned no data.');
  const totalMs = performance.now() - started;

  exportResult = {
    mode,
    voiceName: src.voiceName,
    musicName: src.musicName,
    durationS: src.durationS,
    mixMs,
    audioEncodeMs,
    totalMs,
    bytes: buffer.byteLength,
    videoCodec,
    audioCodec: audio.decoderCodec,
    audioPackets: audio.packets.length,
    duckMinDb,
    voiceFraction,
  };
  showInPlayer(buffer);

  if (mode === 'test') {
    setStatus('Measuring sync in the exported file…');
    sync = await measureSync(buffer);
  }
  refreshReport();
  showResults();
  setStatus('Done.');
}

function showInPlayer(buffer: ArrayBuffer): void {
  if (playerUrl) URL.revokeObjectURL(playerUrl);
  playerUrl = URL.createObjectURL(new Blob([buffer], { type: 'video/mp4' }));
  player.src = playerUrl;
  saveLink.href = playerUrl;
  saveLink.download = 's3-audio.mp4';
  saveLink.hidden = false;
}

function showResults(): void {
  // The report has every number; the table repeats the main ones.
  for (const line of reportBox.value.split('\n')) {
    const m = /^(Total export time[^:]*|File size|Audio codec reported|PASS|FAIL)(:)(.*)$/.exec(line);
    if (m) addResult(m[1] ?? '', (m[3] ?? '').trim());
  }
}

// ---- Sync measurement --------------------------------------------------------

async function measureSync(buffer: ArrayBuffer): Promise<S3SyncResult> {
  const input = new Input({ source: new BlobSource(new Blob([buffer])), formats: ALL_FORMATS });
  const result: S3SyncResult = { clickS: null, flashS: null, audioStartS: null, videoStartS: null };

  const audioTrack = await input.getPrimaryAudioTrack();
  if (audioTrack) {
    result.audioStartS = await audioTrack.getFirstTimestamp();
    const sink = new AudioBufferSink(audioTrack);
    const pieces: Float32Array[] = [];
    let startS: number | null = null;
    for await (const wrapped of sink.buffers(SYNC_TIME_S - 0.5, SYNC_TIME_S + 0.5)) {
      startS ??= wrapped.timestamp;
      // Mono sum of the decoded channels.
      const b = wrapped.buffer;
      const mono = new Float32Array(b.length);
      for (let c = 0; c < b.numberOfChannels; c++) {
        const data = b.getChannelData(c);
        for (let i = 0; i < b.length; i++) mono[i] = (mono[i] ?? 0) + (data[i] ?? 0) / b.numberOfChannels;
      }
      pieces.push(mono);
    }
    const total = pieces.reduce((n, p) => n + p.length, 0);
    const joined = new Float32Array(total);
    let offset = 0;
    for (const p of pieces) {
      joined.set(p, offset);
      offset += p.length;
    }
    if (startS !== null && total > 0) {
      result.clickS = findClickTime(joined, audioTrack.sampleRate, startS);
      log(`decoded audio ${startS.toFixed(4)}–${(startS + total / audioTrack.sampleRate).toFixed(4)} s, click at ${result.clickS.toFixed(4)} s`);
    }
  }

  const videoTrack = await input.getPrimaryVideoTrack();
  if (videoTrack) {
    result.videoStartS = await videoTrack.getFirstTimestamp();
    const sink = new VideoSampleSink(videoTrack);
    const canvas = new OffscreenCanvas(54, 96);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const frames: FrameLuma[] = [];
    if (ctx) {
      for await (const sample of sink.samples(SYNC_TIME_S - 0.2, SYNC_TIME_S + 0.2)) {
        try {
          sample.draw(ctx, 0, 0, canvas.width, canvas.height);
          frames.push({ timestampS: sample.timestamp, meanLuma: meanLuma(ctx.getImageData(0, 0, canvas.width, canvas.height).data) });
        } finally {
          sample.close();
        }
      }
    }
    log(`frames near 1 s: ${frames.map((f) => `${f.timestampS.toFixed(3)}→${f.meanLuma.toFixed(0)}`).join(', ')}`);
    result.flashS = pickFlashFrame(frames)?.timestampS ?? null;
  }
  return result;
}

// ---- Wiring ------------------------------------------------------------------

async function init(): Promise<void> {
  refreshReport();
  if (typeof VideoEncoder === 'undefined' || typeof OfflineAudioContext === 'undefined') {
    setStatus('This browser lacks WebCodecs or Web Audio. Use current Chrome or Edge.', true);
    exportButton.disabled = true;
    return;
  }
  aacSupported = await probeAudioConfig(AAC_CONFIG);
  log(`AudioEncoder.isConfigSupported(${JSON.stringify(AAC_CONFIG)}): ${String(aacSupported)}`);
  refreshReport();
  if (aacSupported !== true) {
    // The task says: if AAC is not supported, stop. No Opus substitution.
    aacLabel.textContent = `AAC-LC 48 kHz stereo 128 kbps: NOT supported (${String(aacSupported)}). Export is disabled.`;
    aacLabel.className = 'error';
    exportButton.disabled = true;
    return;
  }
  aacLabel.textContent = 'AAC-LC 48 kHz stereo 128 kbps: supported.';
}

exportButton.addEventListener('click', async () => {
  exportButton.disabled = true;
  try {
    await runExport();
  } catch (error) {
    setStatus(`Export failed: ${String(error)}`, true);
    log(`export failed: ${String(error)}`);
  } finally {
    exportButton.disabled = false;
  }
});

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

void init();

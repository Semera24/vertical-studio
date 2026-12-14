// Generated test media for browser checks (no real phone clips in this repo).
// Deterministic: colours and text only, no randomness.

import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, type Rotation } from 'mediabunny';

export interface ClipSpec {
  name: string;
  width: number;
  height: number;
  seconds: number;
  rotation: Rotation;
  colour: string;
  codec: 'avc' | 'hevc';
  fps?: number;
}

/** An MP4 with a solid colour and the frame number, H.264 (or HEVC), no audio. */
export async function makeClip(spec: ClipSpec): Promise<File> {
  const fps = spec.fps ?? 30;
  const canvas = new OffscreenCanvas(spec.width, spec.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat(), target });
  const source = new CanvasSource(canvas, { codec: spec.codec, bitrate: 2_000_000, keyFrameInterval: 1 });
  output.addVideoTrack(source, { rotation: spec.rotation, frameRate: fps });
  await output.start();
  const frames = Math.round(spec.seconds * fps);
  for (let i = 0; i < frames; i++) {
    ctx.fillStyle = spec.colour;
    ctx.fillRect(0, 0, spec.width, spec.height);
    ctx.fillStyle = spec.colour === '#050505' ? '#151515' : '#ffffff';
    ctx.font = `${Math.round(spec.height / 8)}px sans-serif`;
    ctx.fillText(`↑ ${i}`, spec.width * 0.1, spec.height * 0.5);
    await source.add(i / fps, 1 / fps);
  }
  await output.finalize();
  const buffer = target.buffer;
  if (!buffer) throw new Error('no output');
  return new File([buffer], spec.name, { type: 'video/mp4' });
}

/** A PNG with a colour, a border and a label. */
export async function makeImage(name: string, w: number, h: number, colour = '#c0392b', label = ''): Promise<File> {
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2, Math.round(Math.min(w, h) / 40));
  ctx.strokeRect(ctx.lineWidth, ctx.lineWidth, w - 2 * ctx.lineWidth, h - 2 * ctx.lineWidth);
  if (label) {
    ctx.fillStyle = '#ffffff';
    ctx.font = `${Math.round(h / 6)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2);
  }
  return new File([await canvas.convertToBlob({ type: 'image/png' })], name, { type: 'image/png' });
}

/** A test "voice": 160 Hz bursts (on 1.0–2.0 s and 3.0–4.0 s of every 5 s), mono. */
export function makeVoice(sampleRate: number, seconds: number): AudioBuffer {
  const length = Math.round(sampleRate * seconds);
  const buffer = new AudioBuffer({ length, numberOfChannels: 1, sampleRate });
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const m = t % 5;
    const on = (m >= 1 && m < 2) || (m >= 3 && m < 4);
    data[i] = on ? 0.3 * Math.sin(2 * Math.PI * 160 * t) : 0;
  }
  return buffer;
}

/** A test "music" bed: an A-minor chord, stereo. */
export function makeMusic(sampleRate: number, seconds: number): AudioBuffer {
  const length = Math.round(sampleRate * seconds);
  const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate });
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      data[i] = 0.08 * (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 261.63 * t) + Math.sin(2 * Math.PI * 329.63 * t));
    }
  }
  return buffer;
}

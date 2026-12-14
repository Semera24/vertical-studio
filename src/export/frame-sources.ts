// Media handles for rendering outside the editor (export worker, and later the
// preview). A scene draws synchronously, so each handle has an async
// `prepare(t)` that decodes the frame for local time t first; `draw` then uses
// it. Video is read in order with Mediabunny's VideoSampleSink (WebCodecs
// decode); a backwards or far jump restarts the reader. Every VideoSample and
// VideoFrame is closed, and counted so the export log can prove it.

import { ALL_FORMATS, BlobSource, Input, VideoSampleSink, type VideoSample } from 'mediabunny';
import { drawPart, type Rotation, type SourceGeometry } from '../engine/autofit';
import type { DrawContext } from '../engine/context';
import type { Rect } from '../engine/safe-zones';
import type { MediaHandle } from '../templates/types';

export interface FrameCounts {
  samplesOpened: number;
  samplesClosed: number;
  videoFramesOpened: number;
  videoFramesClosed: number;
}

export function newFrameCounts(): FrameCounts {
  return { samplesOpened: 0, samplesClosed: 0, videoFramesOpened: 0, videoFramesClosed: 0 };
}

export interface PreparedHandle extends MediaHandle {
  /** Makes the frame for local time t ready for draw(). */
  prepare(t: number): Promise<void>;
  /** Frees decoders and frames. The handle cannot be used after this. */
  close(): void;
}

/** Forward jumps up to this far keep reading in order instead of seeking. */
const MAX_SKIP_S = 2;

function toRotation(r: number): Rotation {
  return r === 90 || r === 180 || r === 270 ? r : 0;
}

export async function openVideoHandle(file: Blob, trimStartS: number, counts: FrameCounts, trimEndS?: number): Promise<PreparedHandle> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) {
    input.dispose();
    throw new Error('The clip has no video track.');
  }
  if (!(await track.canDecode())) {
    input.dispose();
    throw new Error(`This browser cannot decode the clip's ${track.codec ?? 'unknown'} video.`);
  }
  const first = await track.getFirstTimestamp();
  const end = first + (await track.computeDuration());
  const rotation = toRotation(track.rotation);
  const sink = new VideoSampleSink(track);
  const lastFrameTime = Math.max(first, end - 1 / 120);
  const fileDuration = end - first;
  const trim = Math.min(Math.max(0, trimStartS), Math.max(0, fileDuration - 1 / 30));
  // The used part ends at trimEndS (if set and after the in point) or at the file end.
  const usedEnd = trimEndS !== undefined && trimEndS > trim ? Math.min(fileDuration, trimEndS) : fileDuration;

  let reader: AsyncGenerator<VideoSample, void, unknown> | null = null;
  let current: VideoSample | null = null;
  let frame: VideoFrame | null = null;
  let pending: VideoSample | null = null;

  const closeSample = (s: VideoSample | null) => {
    if (!s) return;
    s.close();
    counts.samplesClosed++;
  };
  const setCurrent = (s: VideoSample) => {
    if (frame) {
      frame.close();
      counts.videoFramesClosed++;
    }
    closeSample(current);
    current = s;
    frame = s.toVideoFrame();
    counts.videoFramesOpened++;
  };
  const covers = (s: VideoSample, ts: number) => ts >= s.timestamp && ts < s.timestamp + Math.max(s.duration, 1e-6);
  const stopReader = async () => {
    closeSample(pending);
    pending = null;
    if (reader) await reader.return(undefined);
    reader = null;
  };

  const handle: PreparedHandle = {
    kind: 'video',
    width: track.displayWidth,
    height: track.displayHeight,
    durationS: Math.max(0, usedEnd - trim),
    async prepare(t) {
      const ts = Math.min(lastFrameTime, first + Math.min(usedEnd - 1 / 120, trim + Math.max(0, t)));
      if (current && covers(current, ts)) return;
      const behind = current === null || ts < current.timestamp || ts - current.timestamp > MAX_SKIP_S;
      if (behind || !reader) {
        await stopReader();
        reader = sink.samples(ts);
      }
      // Read forward until the sample that covers ts (or the last one).
      for (;;) {
        let next = pending;
        pending = null;
        if (!next) {
          const r = await reader.next();
          if (r.done) return; // past the end: keep the last frame
          next = r.value;
          counts.samplesOpened++;
        }
        if (current && next.timestamp > ts) {
          // A gap in the clip: keep this sample for later, show the current one.
          pending = next;
          return;
        }
        setCurrent(next);
        if (covers(next, ts)) return;
      }
    },
    draw(ctx: DrawContext, _t: number, src: Rect, dst: Rect) {
      if (!frame) return;
      const geometry: SourceGeometry = { width: frame.displayWidth, height: frame.displayHeight, rotation };
      drawPart(ctx, frame, geometry, { src, dst });
    },
    close() {
      void stopReader();
      if (frame) {
        frame.close();
        counts.videoFramesClosed++;
        frame = null;
      }
      closeSample(current);
      current = null;
      input.dispose();
    },
  };
  return handle;
}

export async function openImageHandle(file: Blob): Promise<PreparedHandle> {
  // 'from-image' applies the EXIF orientation, so the bitmap is already upright.
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  return {
    kind: 'image',
    width: bitmap.width,
    height: bitmap.height,
    async prepare() {},
    draw(ctx: DrawContext, _t: number, src: Rect, dst: Rect) {
      drawPart(ctx, bitmap, { width: bitmap.width, height: bitmap.height, rotation: 0 }, { src, dst });
    },
    close() {
      bitmap.close();
    },
  };
}

/** A stand-in handle that only records which local times the scene asks for. */
export function recordingHandle(real: MediaHandle, key: string, requests: Map<string, number>): MediaHandle {
  return {
    kind: real.kind,
    width: real.width,
    height: real.height,
    durationS: real.durationS,
    draw(_ctx, t) {
      requests.set(key, t);
    },
  };
}

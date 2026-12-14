// Web Worker: makes an H.264 proxy with Mediabunny's Conversion (WebCodecs
// decode -> resize -> encode), off the main thread. One job at a time per
// worker; proxy-client.ts creates a worker per job.

import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, ConversionCanceledError, Input, Mp4OutputFormat, Output } from 'mediabunny';
import { isProxyRequest, type ProxyReply } from './proxy-spec';

interface Job {
  jobId: number;
  conversion: Conversion | null;
  canceled: boolean;
}

let current: Job | null = null;

function reply(message: ProxyReply, transfer: Transferable[] = []): void {
  self.postMessage(message, { transfer });
}

async function start(jobId: number, file: Blob, width: number, height: number, keyFrameIntervalS: number, bitrate: number): Promise<void> {
  const job: Job = { jobId, conversion: null, canceled: false };
  current = job;
  const t0 = performance.now();
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const conversion = await Conversion.init({
      input,
      output,
      tracks: 'primary',
      video: {
        width,
        height,
        fit: 'contain',
        codec: 'avc',
        bitrate,
        keyFrameInterval: keyFrameIntervalS,
        // Bake the phone's rotation into the pixels: a proxy always has rotation 0.
        allowTransformationMetadata: false,
      },
      // Preview audio comes from the original; the proxy is picture only.
      audio: { discard: true },
      showWarnings: false,
    });
    job.conversion = conversion;
    if (!conversion.isValid) {
      const reasons = conversion.discardedTracks.map((d) => `${d.track.type}: ${d.reason}`).join(', ');
      reply({ type: 'error', jobId, message: `This clip cannot be converted to an H.264 proxy in this browser (${reasons || 'no usable video track'}).` });
      return;
    }
    if (job.canceled) {
      reply({ type: 'canceled', jobId });
      return;
    }
    conversion.onProgress = (progress) => reply({ type: 'progress', jobId, progress });
    await conversion.execute();
    const data = target.buffer;
    if (!data) throw new Error('The proxy file is empty.');
    reply({ type: 'done', jobId, data, ms: performance.now() - t0 }, [data]);
  } catch (error) {
    if (error instanceof ConversionCanceledError || job.canceled) reply({ type: 'canceled', jobId });
    else reply({ type: 'error', jobId, message: error instanceof Error ? error.message : String(error) });
  } finally {
    input.dispose();
    if (current === job) current = null;
  }
}

self.addEventListener('message', (event: MessageEvent<unknown>) => {
  const msg = event.data;
  if (!isProxyRequest(msg)) return;
  if (msg.type === 'cancel') {
    if (current && current.jobId === msg.jobId) {
      current.canceled = true;
      void current.conversion?.cancel();
    }
    return;
  }
  void start(msg.jobId, msg.file, msg.width, msg.height, msg.keyFrameIntervalS, msg.bitrate);
});

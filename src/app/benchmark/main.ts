// Export benchmark (Q23). Exposes window.benchmark.run() for scripts/benchmark.mjs.
import { formatExportLog } from '../../export/job';
import { runExport } from '../../export/exporter';
import { renderMix } from '../../export/mix-render';
import { buildExportSpec } from '../../export/project-inputs';
import { parseMixPlan } from '../../media/mix-plan';
import { newProject, type Project } from '../../project/schema';
import { manifest } from '../../templates/cafe-promo-01/scene';
import { loadFonts } from '../fonts';
import { makeClip, makeImage, makeMusic, makeVoice } from '../generated-media';

export interface BenchRun {
  run: number;
  exportS: number;
  bytes: number;
  frames: number;
  framesPerS: number;
  /** Largest page JS heap seen during the run (Chromium only; the worker is not included). */
  peakHeapMB: number | null;
  log: string;
}

export interface BenchResult {
  durationS: number;
  runs: BenchRun[];
  userAgent: string;
  brands: string;
  hardwareConcurrency: number;
  deviceMemoryGB: number | null;
  gpu: string;
  mediaSetupS: number;
}

function numberProp(obj: unknown, key: string): number | null {
  if (typeof obj !== 'object' || obj === null || !(key in obj)) return null;
  const v: unknown = Reflect.get(obj, key);
  return typeof v === 'number' ? v : null;
}

function heapMB(): number | null {
  const mem: unknown = 'memory' in performance ? Reflect.get(performance, 'memory') : undefined;
  const used = numberProp(mem, 'usedJSHeapSize');
  return used === null ? null : used / 2 ** 20;
}

function gpuName(): string {
  const gl = document.createElement('canvas').getContext('webgl');
  if (!gl) return 'unknown (no WebGL)';
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name: unknown = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return typeof name === 'string' ? name : 'unknown';
}

function brandsText(): string {
  const data: unknown = 'userAgentData' in navigator ? Reflect.get(navigator, 'userAgentData') : undefined;
  if (typeof data !== 'object' || data === null || !('brands' in data) || !Array.isArray(data.brands)) return '';
  const list: unknown[] = data.brands;
  return list
    .flatMap((b) => (typeof b === 'object' && b !== null && 'brand' in b && 'version' in b ? [`${String(b.brand)} ${String(b.version)}`] : []))
    .join(', ');
}

/** A 30 s project: two portrait 1080x1920 clips, one rotated landscape clip, one large photo, logo, Amharic text, voice + ducked music. */
async function buildProject(): Promise<{ project: Project; files: Map<string, File> }> {
  const files = new Map<string, File>([
    ['c1', await makeClip({ name: 'portrait-1.mp4', width: 1080, height: 1920, seconds: 7, rotation: 0, colour: '#2e86de', codec: 'avc' })],
    ['c2', await makeClip({ name: 'landscape.mp4', width: 1920, height: 1080, seconds: 7, rotation: 90, colour: '#10ac84', codec: 'avc' })],
    ['c3', await makeClip({ name: 'portrait-2.mp4', width: 1080, height: 1920, seconds: 7, rotation: 0, colour: '#8e44ad', codec: 'avc' })],
    ['p1', await makeImage('photo.png', 3024, 4032, '#e67e22', 'PHOTO')],
    ['logo', await makeImage('logo.png', 600, 600, '#222f3e', 'LOGO')],
  ]);
  const project: Project = {
    ...newProject('Benchmark', manifest.id),
    media: [...files].map(([id, f]) => ({ id, path: `media/${f.name}`, kind: f.type.startsWith('video') ? 'video' : 'image', originalName: f.name })),
    slots: {
      clip1: { kind: 'media', mediaId: 'c1' },
      clip2: { kind: 'media', mediaId: 'c2' },
      clip3: { kind: 'media', mediaId: 'p1' },
      clip4: { kind: 'media', mediaId: 'c3' },
      logo: { kind: 'media', mediaId: 'logo' },
      headline: { kind: 'text', value: 'ሰላም ካፌ፤ ትኩስ ቡና በየቀኑ' },
      price: { kind: 'text', value: '120 ብር' },
      phone: { kind: 'text', value: '0911 23 45 67' },
    },
  };
  return { project, files };
}

async function run(runs = 3, durationS = 30): Promise<BenchResult> {
  await loadFonts();
  const s0 = performance.now();
  const { project, files } = await buildProject();
  const voice = makeVoice(48_000, durationS);
  const music = makeMusic(48_000, durationS);
  const mediaSetupS = (performance.now() - s0) / 1000;
  const plan = parseMixPlan({
    durationS,
    tracks: [
      { id: 'voice', role: 'voice', source: { kind: 'file', path: 'audio/voice.wav' }, startS: 0 },
      { id: 'music', role: 'music', source: { kind: 'file', path: 'audio/music.wav' }, startS: 0, gainDb: -6, fadeOutS: 1, duckUnderVoice: true },
    ],
  });
  if (!plan.ok) throw new Error(plan.error);
  const out: BenchRun[] = [];
  for (let i = 1; i <= runs; i++) {
    let peak = heapMB();
    const timer = setInterval(() => {
      const h = heapMB();
      if (h !== null && (peak === null || h > peak)) peak = h;
    }, 250);
    const t0 = performance.now();
    try {
      // Timed from the click: mix, spec, worker export, mux.
      const m0 = performance.now();
      const audio = await renderMix(plan.plan, new Map([['voice', voice], ['music', music]]));
      const mixMs = performance.now() - m0;
      const spec = buildExportSpec(project, manifest, (id) => files.get(id), { durationS });
      if (!spec.ok) throw new Error(spec.error);
      const result = await runExport(spec.spec, audio, { mixMs });
      const exportS = (performance.now() - t0) / 1000;
      out.push({
        run: i,
        exportS,
        bytes: result.blob.size,
        frames: result.log.frames,
        framesPerS: result.log.frames / exportS,
        peakHeapMB: peak,
        log: formatExportLog(result.log),
      });
    } finally {
      clearInterval(timer);
    }
  }
  return {
    durationS,
    runs: out,
    userAgent: navigator.userAgent,
    brands: brandsText(),
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemoryGB: numberProp(navigator, 'deviceMemory'),
    gpu: gpuName(),
    mediaSetupS,
  };
}

Object.assign(window, { benchmark: { run } });

const button = document.getElementById('run');
const status = document.getElementById('status');
const outEl = document.getElementById('out');
button?.addEventListener('click', () => {
  if (status) status.textContent = 'Running (about a minute)…';
  run()
    .then((r) => {
      if (status) status.textContent = 'Done';
      if (outEl) outEl.textContent = JSON.stringify({ ...r, runs: r.runs.map(({ log: _log, ...x }) => x) }, null, 2);
    })
    .catch((e: unknown) => {
      if (status) status.textContent = `Failed: ${e instanceof Error ? e.message : String(e)}`;
    });
});

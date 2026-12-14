// Startup checks and diagnostics (requirement R9). Pure logic: every browser
// capability comes in through `Capabilities`, so the tests inject fakes and the
// app injects the real browser (browser-capabilities.ts).

export type CheckStatus = 'pass' | 'fail' | 'warn' | 'info';

export type CheckId = 'browser' | 'webcodecs' | 'h264-encode' | 'aac-encode' | 'hevc-decode' | 'file-system-access' | 'opfs' | 'fonts' | 'memory';

export interface CheckResult {
  id: CheckId;
  label: string;
  status: CheckStatus;
  /** True when a failure blocks export. */
  required: boolean;
  /** What was found, in plain words. */
  detail: string;
  /** What to do about it; empty when nothing needs doing. */
  fix: string;
}

export interface BrowserInfo {
  name: 'Chrome' | 'Edge' | 'Firefox' | 'Safari' | 'Opera' | 'unknown';
  /** Major version, or null when unknown. */
  version: number | null;
}

export interface FontFaceStatus {
  label: string;
  /** FontFace.status after load(): 'loaded' is the only good value. */
  status: string;
  error: string | null;
}

export interface MemoryInfo {
  /** navigator.deviceMemory (GB, rounded by the browser), if exposed. */
  deviceMemoryGB?: number;
  /** performance.memory.jsHeapSizeLimit in MB (Chromium only), if exposed. */
  heapLimitMB?: number;
  /** performance.memory.usedJSHeapSize in MB, if exposed. */
  heapUsedMB?: number;
}

/** Everything the checks need from the browser. Each probe may throw; that counts as a fail with the error text. */
export interface Capabilities {
  userAgent: string;
  /** navigator.userAgentData.brands, when the browser has it. */
  brands?: ReadonlyArray<{ brand: string; version: string }>;
  hasWebCodecs(): boolean;
  /** Codec string of the H.264 config the encoder accepts at 1080x1920 30 fps, or null. */
  h264Encode(): Promise<string | null>;
  aacEncode(): Promise<boolean>;
  hevcDecode(): Promise<boolean>;
  hasFileSystemAccess(): boolean;
  /** Writes and reads back a small file in the origin private file system. */
  opfs(): Promise<boolean>;
  /** Per-file load status of the bundled fonts (not document.fonts.check). */
  fonts(): Promise<FontFaceStatus[]>;
  memory(): MemoryInfo | null;
}

/** Oldest Chromium major version these checks treat as known to work (WebCodecs AAC encode landed in 107; the app was built on 156+). */
export const MIN_CHROMIUM = 120;

/** Reads the browser and its major version from client hints, else from the user-agent string. */
export function parseBrowser(userAgent: string, brands?: ReadonlyArray<{ brand: string; version: string }>): BrowserInfo {
  if (brands && brands.length > 0) {
    const find = (name: string) => brands.find((b) => b.brand === name);
    const pick = find('Microsoft Edge') ? { name: 'Edge' as const, b: find('Microsoft Edge') } : find('Opera') ? { name: 'Opera' as const, b: find('Opera') } : find('Google Chrome') ? { name: 'Chrome' as const, b: find('Google Chrome') } : find('Chromium') ? { name: 'Chrome' as const, b: find('Chromium') } : null;
    if (pick?.b) {
      const v = Number.parseInt(pick.b.version, 10);
      return { name: pick.name, version: Number.isFinite(v) ? v : null };
    }
  }
  const m = (re: RegExp): number | null => {
    const r = re.exec(userAgent);
    return r?.[1] ? Number.parseInt(r[1], 10) : null;
  };
  if (/Edg\//.test(userAgent)) return { name: 'Edge', version: m(/Edg\/(\d+)/) };
  if (/OPR\//.test(userAgent)) return { name: 'Opera', version: m(/OPR\/(\d+)/) };
  if (/Firefox\//.test(userAgent)) return { name: 'Firefox', version: m(/Firefox\/(\d+)/) };
  if (/Chrome\//.test(userAgent)) return { name: 'Chrome', version: m(/Chrome\/(\d+)/) };
  if (/Safari\//.test(userAgent) && /Version\//.test(userAgent)) return { name: 'Safari', version: m(/Version\/(\d+)/) };
  return { name: 'unknown', version: null };
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

async function attempt<T>(probe: () => Promise<T> | T): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    return { ok: true, value: await probe() };
  } catch (e) {
    return { ok: false, error: errorText(e) };
  }
}

const USE_CHROME = 'Use the latest Google Chrome or Microsoft Edge on the laptop.';

export async function runStartupChecks(caps: Capabilities): Promise<CheckResult[]> {
  const out: CheckResult[] = [];

  const browser = parseBrowser(caps.userAgent, caps.brands);
  const chromium = browser.name === 'Chrome' || browser.name === 'Edge' || browser.name === 'Opera';
  const label = `${browser.name}${browser.version !== null ? ` ${browser.version}` : ''}`;
  if (chromium && browser.version !== null && browser.version >= MIN_CHROMIUM) {
    out.push({ id: 'browser', label: 'Browser and version', status: 'pass', required: false, detail: label, fix: '' });
  } else if (chromium) {
    out.push({ id: 'browser', label: 'Browser and version', status: 'warn', required: false, detail: `${label} (older than ${MIN_CHROMIUM} or unknown)`, fix: 'Update the browser: in Chrome or Edge open Settings, then About, and let it update.' });
  } else {
    out.push({ id: 'browser', label: 'Browser and version', status: 'warn', required: false, detail: `${label}: not tested with this app`, fix: USE_CHROME });
  }

  const webcodecs = await attempt(() => caps.hasWebCodecs());
  const hasCodecs = webcodecs.ok && webcodecs.value;
  out.push(
    hasCodecs
      ? { id: 'webcodecs', label: 'WebCodecs (video and audio engine)', status: 'pass', required: true, detail: 'Available', fix: '' }
      : { id: 'webcodecs', label: 'WebCodecs (video and audio engine)', status: 'fail', required: true, detail: webcodecs.ok ? 'Not available in this browser' : webcodecs.error, fix: `${USE_CHROME} The page must be opened from localhost or https.` },
  );

  const h264 = hasCodecs ? await attempt(() => caps.h264Encode()) : ({ ok: true, value: null } as const);
  out.push(
    h264.ok && h264.value
      ? { id: 'h264-encode', label: 'H.264 video export', status: 'pass', required: true, detail: `1080x1920 at 30 fps (${h264.value})`, fix: '' }
      : { id: 'h264-encode', label: 'H.264 video export', status: 'fail', required: true, detail: h264.ok ? 'This browser cannot encode H.264 at 1080x1920' : h264.error, fix: `${USE_CHROME} Update the graphics driver if it still fails.` },
  );

  const aac = hasCodecs ? await attempt(() => caps.aacEncode()) : ({ ok: true, value: false } as const);
  out.push(
    aac.ok && aac.value
      ? { id: 'aac-encode', label: 'AAC audio export', status: 'pass', required: true, detail: 'AAC-LC 48 kHz stereo', fix: '' }
      : { id: 'aac-encode', label: 'AAC audio export', status: 'fail', required: true, detail: aac.ok ? 'This browser cannot encode AAC audio' : aac.error, fix: `${USE_CHROME} (Chromium builds without proprietary codecs, such as plain Chromium on Linux, cannot do this.)` },
  );

  const hevc = hasCodecs ? await attempt(() => caps.hevcDecode()) : ({ ok: true, value: false } as const);
  out.push(
    hevc.ok && hevc.value
      ? { id: 'hevc-decode', label: 'HEVC (iPhone) clips', status: 'pass', required: false, detail: 'Can read HEVC clips', fix: '' }
      : { id: 'hevc-decode', label: 'HEVC (iPhone) clips', status: 'warn', required: false, detail: hevc.ok ? 'Cannot read HEVC clips here' : hevc.error, fix: 'iPhone clips may not open. On the iPhone set Settings > Camera > Formats > Most Compatible, or convert the clips to H.264.' },
  );

  const fsa = await attempt(() => caps.hasFileSystemAccess());
  out.push(
    fsa.ok && fsa.value
      ? { id: 'file-system-access', label: 'Save to a folder you pick', status: 'pass', required: false, detail: 'Available', fix: '' }
      : { id: 'file-system-access', label: 'Save to a folder you pick', status: 'warn', required: false, detail: 'Not available', fix: 'Projects are kept in browser storage and videos are downloaded instead. Use Chrome or Edge to save into a folder.' },
  );

  const opfs = await attempt(() => caps.opfs());
  out.push(
    opfs.ok && opfs.value
      ? { id: 'opfs', label: 'Browser storage (projects and cache)', status: 'pass', required: false, detail: 'Writes and reads back', fix: '' }
      : { id: 'opfs', label: 'Browser storage (projects and cache)', status: 'warn', required: false, detail: opfs.ok ? 'Not available' : opfs.error, fix: 'The project will not be saved between visits. Do not use a private (incognito) window, and check that the disk is not full.' },
  );

  const fonts = await attempt(() => caps.fonts());
  if (fonts.ok) {
    const bad = fonts.value.filter((f) => f.status !== 'loaded');
    out.push(
      fonts.value.length > 0 && bad.length === 0
        ? { id: 'fonts', label: 'Bundled fonts (Amharic and Latin)', status: 'pass', required: true, detail: `${fonts.value.length} files loaded`, fix: '' }
        : {
            id: 'fonts',
            label: 'Bundled fonts (Amharic and Latin)',
            status: 'fail',
            required: true,
            detail: fonts.value.length === 0 ? 'No font files were loaded' : `Not loaded: ${bad.map((f) => `${f.label} (${f.status}${f.error ? `: ${f.error}` : ''})`).join(', ')}`,
            fix: 'Reload the page. If it keeps failing, the app files are incomplete: install or build the app again.',
          },
    );
  } else {
    out.push({ id: 'fonts', label: 'Bundled fonts (Amharic and Latin)', status: 'fail', required: true, detail: fonts.error, fix: 'Reload the page; if it keeps failing, install or build the app again.' });
  }

  const memory = await attempt(() => caps.memory());
  const mem = memory.ok ? memory.value : null;
  const parts: string[] = [];
  if (mem?.deviceMemoryGB !== undefined) parts.push(`device about ${mem.deviceMemoryGB} GB`);
  if (mem?.heapLimitMB !== undefined) parts.push(`page heap limit ${Math.round(mem.heapLimitMB)} MB`);
  if (mem?.heapUsedMB !== undefined) parts.push(`used ${Math.round(mem.heapUsedMB)} MB`);
  const low = mem?.deviceMemoryGB !== undefined && mem.deviceMemoryGB < 8;
  out.push({
    id: 'memory',
    label: 'Memory',
    status: low ? 'warn' : 'info',
    required: false,
    detail: parts.length > 0 ? parts.join(', ') : 'Not reported by this browser',
    fix: low ? 'Close other tabs and apps before exporting; keep 4K clips short or turn on proxies.' : '',
  });

  return out;
}

/** Export is allowed only when no required check failed. */
export function exportAllowed(results: readonly CheckResult[]): boolean {
  return results.every((r) => !r.required || r.status !== 'fail');
}

/** Reasons export is blocked, one line each. */
export function exportBlockReasons(results: readonly CheckResult[]): string[] {
  return results.filter((r) => r.required && r.status === 'fail').map((r) => `${r.label}: ${r.detail}`);
}

export interface ReportContext {
  appVersion: string;
  /** ISO time the report was made. */
  createdAt: string;
  userAgent: string;
  /** Recent log lines (oldest first). */
  log?: readonly string[];
  /** Free lines, for example the project and template ids. */
  extra?: readonly string[];
}

const MARK: Record<CheckStatus, string> = { pass: 'PASS', fail: 'FAIL', warn: 'WARN', info: 'INFO' };

/** The text the "Copy diagnostics" button copies. Plain text, safe to paste into a chat. */
export function diagnosticsReport(results: readonly CheckResult[], ctx: ReportContext): string {
  const lines = [
    'Vertical Studio diagnostics',
    `App version: ${ctx.appVersion}`,
    `Made: ${ctx.createdAt}`,
    `User agent: ${ctx.userAgent}`,
    `Export allowed: ${exportAllowed(results) ? 'yes' : 'no'}`,
    '',
    'Checks:',
  ];
  for (const r of results) {
    lines.push(`[${MARK[r.status]}] ${r.label}${r.required ? ' (required)' : ''}: ${r.detail}`);
    if (r.fix && r.status !== 'pass') lines.push(`       Fix: ${r.fix}`);
  }
  if (ctx.extra && ctx.extra.length > 0) lines.push('', ...ctx.extra);
  if (ctx.log && ctx.log.length > 0) lines.push('', `Recent log (${ctx.log.length} lines):`, ...ctx.log);
  return lines.join('\n');
}

/** A small in-memory log of recent errors and events, for the diagnostics report. */
export class DiagnosticsLog {
  private readonly entries: string[] = [];
  constructor(
    private readonly max = 200,
    private readonly now: () => Date = () => new Date(),
  ) {}

  add(level: 'info' | 'warn' | 'error', message: string): void {
    const line = `${this.now().toISOString()} ${level.toUpperCase()} ${message.replace(/\s+/g, ' ').slice(0, 500)}`;
    this.entries.push(line);
    if (this.entries.length > this.max) this.entries.splice(0, this.entries.length - this.max);
  }

  lines(): string[] {
    return [...this.entries];
  }
}

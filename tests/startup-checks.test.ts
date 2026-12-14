import { describe, expect, it } from 'vitest';
import { DiagnosticsLog, diagnosticsReport, exportAllowed, exportBlockReasons, parseBrowser, runStartupChecks, type Capabilities, type CheckId, type CheckResult } from '../src/app/startup/checks';

const EDGE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0';
const MAC_CHROME_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
const FIREFOX_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';
const SAFARI_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15';

function goodCaps(over: Partial<Capabilities> = {}): Capabilities {
  return {
    userAgent: EDGE_UA,
    brands: [
      { brand: 'Chromium', version: '159' },
      { brand: 'Microsoft Edge', version: '159' },
      { brand: 'Not.A/Brand', version: '99' },
    ],
    hasWebCodecs: () => true,
    h264Encode: async () => 'avc1.640028',
    aacEncode: async () => true,
    hevcDecode: async () => true,
    hasFileSystemAccess: () => true,
    opfs: async () => true,
    fonts: async () => [
      { label: 'Ethiopic 400', status: 'loaded', error: null },
      { label: 'Latin 400', status: 'loaded', error: null },
    ],
    memory: () => ({ deviceMemoryGB: 8, heapLimitMB: 4096, heapUsedMB: 40 }),
    ...over,
  };
}

function byId(results: CheckResult[], id: CheckId): CheckResult {
  const r = results.find((x) => x.id === id);
  if (!r) throw new Error(`no check ${id}`);
  return r;
}

describe('parseBrowser', () => {
  it('prefers client hints and names Edge', () => {
    expect(parseBrowser(EDGE_UA, goodCaps().brands)).toEqual({ name: 'Edge', version: 159 });
  });
  it('falls back to the user-agent string', () => {
    expect(parseBrowser(EDGE_UA)).toEqual({ name: 'Edge', version: 159 });
    expect(parseBrowser(MAC_CHROME_UA)).toEqual({ name: 'Chrome', version: 158 });
    expect(parseBrowser(FIREFOX_UA)).toEqual({ name: 'Firefox', version: 140 });
    expect(parseBrowser(SAFARI_UA)).toEqual({ name: 'Safari', version: 19 });
    expect(parseBrowser('curl/8')).toEqual({ name: 'unknown', version: null });
  });
});

describe('runStartupChecks', () => {
  it('passes everything on a good Chromium and allows export', async () => {
    const r = await runStartupChecks(goodCaps());
    expect(r.map((x) => x.id)).toEqual(['browser', 'webcodecs', 'h264-encode', 'aac-encode', 'hevc-decode', 'file-system-access', 'opfs', 'fonts', 'memory']);
    expect(r.filter((x) => x.status === 'fail' || x.status === 'warn')).toEqual([]);
    expect(exportAllowed(r)).toBe(true);
    expect(byId(r, 'h264-encode').detail).toContain('avc1.640028');
    expect(byId(r, 'memory').detail).toContain('8 GB');
  });

  it('blocks export without WebCodecs, and does not call the encoder probes', async () => {
    let probed = false;
    const r = await runStartupChecks(
      goodCaps({
        hasWebCodecs: () => false,
        h264Encode: async () => {
          probed = true;
          return 'x';
        },
      }),
    );
    expect(probed).toBe(false);
    expect(byId(r, 'webcodecs').status).toBe('fail');
    expect(byId(r, 'h264-encode').status).toBe('fail');
    expect(byId(r, 'aac-encode').status).toBe('fail');
    expect(exportAllowed(r)).toBe(false);
    expect(exportBlockReasons(r)).toHaveLength(3);
  });

  it('blocks export when AAC encode is missing (Chromium without proprietary codecs)', async () => {
    const r = await runStartupChecks(goodCaps({ aacEncode: async () => false }));
    expect(byId(r, 'aac-encode').status).toBe('fail');
    expect(byId(r, 'aac-encode').fix).toMatch(/Chrome|Edge/);
    expect(exportAllowed(r)).toBe(false);
  });

  it('turns a throwing probe into a fail with the error text', async () => {
    const r = await runStartupChecks(
      goodCaps({
        h264Encode: async () => {
          throw new Error('GPU process crashed');
        },
      }),
    );
    expect(byId(r, 'h264-encode')).toMatchObject({ status: 'fail', detail: 'GPU process crashed' });
  });

  it('uses the per-file font status: one failed file fails the check', async () => {
    const r = await runStartupChecks(
      goodCaps({
        fonts: async () => [
          { label: 'Ethiopic 400', status: 'error', error: 'NetworkError' },
          { label: 'Latin 400', status: 'loaded', error: null },
        ],
      }),
    );
    expect(byId(r, 'fonts').status).toBe('fail');
    expect(byId(r, 'fonts').detail).toContain('Ethiopic 400 (error: NetworkError)');
    expect(exportAllowed(r)).toBe(false);
    const none = await runStartupChecks(goodCaps({ fonts: async () => [] }));
    expect(byId(none, 'fonts').status).toBe('fail');
  });

  it('only warns for HEVC, folder access and storage; export stays allowed', async () => {
    const r = await runStartupChecks(
      goodCaps({
        hevcDecode: async () => false,
        hasFileSystemAccess: () => false,
        opfs: async () => {
          throw new Error('SecurityError');
        },
      }),
    );
    expect(byId(r, 'hevc-decode').status).toBe('warn');
    expect(byId(r, 'hevc-decode').fix).toContain('Most Compatible');
    expect(byId(r, 'file-system-access').status).toBe('warn');
    expect(byId(r, 'opfs')).toMatchObject({ status: 'warn', detail: 'SecurityError' });
    expect(exportAllowed(r)).toBe(true);
  });

  it('warns about an untested or old browser without blocking', async () => {
    const ff = await runStartupChecks(goodCaps({ userAgent: FIREFOX_UA, brands: [] }));
    expect(byId(ff, 'browser')).toMatchObject({ status: 'warn', required: false });
    const old = await runStartupChecks(goodCaps({ userAgent: EDGE_UA.replaceAll('159', '110'), brands: [] }));
    expect(byId(old, 'browser').status).toBe('warn');
  });

  it('reports memory when available, warns below 8 GB, says so when missing', async () => {
    const low = await runStartupChecks(goodCaps({ memory: () => ({ deviceMemoryGB: 4 }) }));
    expect(byId(low, 'memory').status).toBe('warn');
    const none = await runStartupChecks(goodCaps({ memory: () => null }));
    expect(byId(none, 'memory')).toMatchObject({ status: 'info', detail: 'Not reported by this browser' });
  });
});

describe('diagnosticsReport', () => {
  it('lists every check, the fixes for problems, extra lines and the log', async () => {
    const r = await runStartupChecks(goodCaps({ aacEncode: async () => false }));
    const log = new DiagnosticsLog(3, () => new Date('2026-12-15T10:00:00Z'));
    for (let i = 0; i < 5; i++) log.add('error', `problem ${i}\nsecond line`);
    const text = diagnosticsReport(r, { appVersion: '0.0.0', createdAt: '2026-12-15T10:00:00Z', userAgent: EDGE_UA, log: log.lines(), extra: ['Template: cafe-promo-01'] });
    expect(text).toContain('Export allowed: no');
    expect(text).toContain('[FAIL] AAC audio export (required)');
    expect(text).toContain('Fix:');
    expect(text).toContain('[PASS] H.264 video export');
    expect(text).toContain('Template: cafe-promo-01');
    expect(text).toContain('Recent log (3 lines):');
    expect(text).not.toContain('problem 1');
    expect(text).toContain('2026-12-15T10:00:00.000Z ERROR problem 4 second line');
    expect(text.split('\n').filter((l) => l.startsWith('['))).toHaveLength(9);
  });
});

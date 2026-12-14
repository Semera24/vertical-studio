// The real browser behind the startup checks' `Capabilities`. Kept thin: all
// decisions are in checks.ts, which the tests drive with fakes.

import { AAC_CONFIG, probeAudioConfig } from '../../export/audio-encode';
import { pickH264Config } from '../../export/video-encode';
import { loadFonts } from '../fonts';
import type { Capabilities, FontFaceStatus, MemoryInfo } from './checks';

/** A typical iPhone HEVC clip (Main profile, level 4.1); same family the media check uses. */
const HEVC_DECODE: VideoDecoderConfig = { codec: 'hvc1.1.6.L123.B0', codedWidth: 1920, codedHeight: 1080 };

function numberProp(obj: unknown, key: string): number | undefined {
  if (typeof obj !== 'object' || obj === null || !(key in obj)) return undefined;
  const v: unknown = Reflect.get(obj, key);
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function brandsOf(nav: Navigator): Array<{ brand: string; version: string }> | undefined {
  const data: unknown = 'userAgentData' in nav ? Reflect.get(nav, 'userAgentData') : undefined;
  if (typeof data !== 'object' || data === null || !('brands' in data) || !Array.isArray(data.brands)) return undefined;
  const out: Array<{ brand: string; version: string }> = [];
  const list: unknown[] = data.brands;
  for (const b of list) {
    if (typeof b === 'object' && b !== null && 'brand' in b && 'version' in b && typeof b.brand === 'string' && typeof b.version === 'string') out.push({ brand: b.brand, version: b.version });
  }
  return out;
}

/** Font results are loaded once and shared with the editor (it needs the fonts anyway). */
let fontsOnce: Promise<FontFaceStatus[]> | null = null;
export function loadedFonts(): Promise<FontFaceStatus[]> {
  fontsOnce ??= loadFonts();
  return fontsOnce;
}

export function browserCapabilities(): Capabilities {
  const result: Capabilities = {
    userAgent: navigator.userAgent,
    hasWebCodecs: () => typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined' && typeof AudioEncoder !== 'undefined' && typeof VideoFrame !== 'undefined',
    h264Encode: async () => (await pickH264Config(1080, 1920, 30, 8_000_000))?.codec ?? null,
    aacEncode: async () => (await probeAudioConfig(AAC_CONFIG)) === true,
    hevcDecode: async () => (await VideoDecoder.isConfigSupported(HEVC_DECODE)).supported === true,
    hasFileSystemAccess: () => 'showDirectoryPicker' in window,
    opfs: async () => {
      if (!navigator.storage?.getDirectory) return false;
      const root = await navigator.storage.getDirectory();
      const name = 'startup-check.txt';
      const handle = await root.getFileHandle(name, { create: true });
      const w = await handle.createWritable();
      await w.write('ok');
      await w.close();
      const text = await (await handle.getFile()).text();
      await root.removeEntry(name);
      return text === 'ok';
    },
    fonts: () => loadedFonts(),
    memory: (): MemoryInfo | null => {
      const info: MemoryInfo = {};
      const device = numberProp(navigator, 'deviceMemory');
      if (device !== undefined) info.deviceMemoryGB = device;
      const mem: unknown = 'memory' in performance ? Reflect.get(performance, 'memory') : undefined;
      const limit = numberProp(mem, 'jsHeapSizeLimit');
      const used = numberProp(mem, 'usedJSHeapSize');
      if (limit !== undefined) info.heapLimitMB = limit / 2 ** 20;
      if (used !== undefined) info.heapUsedMB = used / 2 ** 20;
      return Object.keys(info).length > 0 ? info : null;
    },
  };
  const brands = brandsOf(navigator);
  if (brands) result.brands = brands;
  return result;
}

/** Copies text to the clipboard; falls back to a selected textarea for older browsers. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

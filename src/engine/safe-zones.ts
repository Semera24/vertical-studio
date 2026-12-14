// Safe zones: the parts of the 1080x1920 frame that are not covered by platform
// buttons, captions, names and progress bars. Text and logos must stay inside
// the safe rectangle and out of any extra blocked rectangles.
//
// SOURCE: these presets are third-party measurements of platform UI templates,
// NOT official pixel values published by TikTok, Meta or YouTube. Recorded
// 2026-12-15 from the operator's instructions (queue task Q10). Platform UIs
// change; re-check with requirements test T4 (upload and look on a phone).

import { FRAME_HEIGHT, FRAME_WIDTH } from './scene';

export interface Margins {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type SafeZonePresetId = 'universal' | 'tiktok' | 'reels' | 'shorts' | 'messaging';

export interface SafeZonePreset {
  id: SafeZonePresetId;
  label: string;
  margins: Margins;
  /** Extra covered areas inside the margins (e.g. TikTok's right-hand button rail). */
  blocked: readonly Rect[];
}

export const SAFE_ZONE_SOURCE =
  'Third-party measurements of platform UI templates, not official pixel values. Recorded 2026-12-15.';
export const SAFE_ZONE_RECORDED = '2026-12-15';

const TIKTOK_RAIL_WIDTH = 180;
const TIKTOK_RAIL_TOP = 840;

export const SAFE_ZONE_PRESETS: Readonly<Record<SafeZonePresetId, SafeZonePreset>> = {
  universal: {
    id: 'universal',
    label: 'Universal (all platforms)',
    margins: { top: 288, bottom: 672, left: 120, right: 192 },
    blocked: [],
  },
  tiktok: {
    id: 'tiktok',
    label: 'TikTok',
    margins: { top: 240, bottom: 660, left: 120, right: 120 },
    // The like / comment / share buttons: 180 px wide from y = 840 down to the bottom.
    blocked: [{ x: FRAME_WIDTH - TIKTOK_RAIL_WIDTH, y: TIKTOK_RAIL_TOP, width: TIKTOK_RAIL_WIDTH, height: FRAME_HEIGHT - TIKTOK_RAIL_TOP }],
  },
  reels: {
    id: 'reels',
    label: 'Instagram / Facebook Reels',
    margins: { top: 270, bottom: 670, left: 65, right: 120 },
    blocked: [],
  },
  shorts: {
    id: 'shorts',
    label: 'YouTube Shorts',
    margins: { top: 288, bottom: 672, left: 48, right: 192 },
    blocked: [],
  },
  messaging: {
    id: 'messaging',
    label: 'Telegram / WhatsApp',
    margins: { top: 60, bottom: 60, left: 60, right: 60 },
    blocked: [],
  },
};

export const SAFE_ZONE_IDS: readonly SafeZonePresetId[] = ['universal', 'tiktok', 'reels', 'shorts', 'messaging'];
/** The platform presets (universal and messaging are not single platforms). */
export const PLATFORM_PRESETS: readonly SafeZonePresetId[] = ['tiktok', 'reels', 'shorts'];
/** Templates and captions lay out inside this preset. */
export const DEFAULT_SAFE_ZONE: SafeZonePresetId = 'universal';

export function isSafeZonePresetId(value: string): value is SafeZonePresetId {
  return (SAFE_ZONE_IDS as readonly string[]).includes(value);
}

export function marginsToRect(m: Margins, width = FRAME_WIDTH, height = FRAME_HEIGHT): Rect {
  return { x: m.left, y: m.top, width: width - m.left - m.right, height: height - m.top - m.bottom };
}

/** The largest margins of the given presets. */
export function combinedMargins(presets: readonly SafeZonePresetId[] = PLATFORM_PRESETS): Margins {
  const out: Margins = { top: 0, bottom: 0, left: 0, right: 0 };
  for (const id of presets) {
    const m = SAFE_ZONE_PRESETS[id].margins;
    out.top = Math.max(out.top, m.top);
    out.bottom = Math.max(out.bottom, m.bottom);
    out.left = Math.max(out.left, m.left);
    out.right = Math.max(out.right, m.right);
  }
  return out;
}

/** Safe rectangle of a preset (default: universal). */
export function safeRect(preset: SafeZonePresetId = DEFAULT_SAFE_ZONE): Rect {
  return marginsToRect(SAFE_ZONE_PRESETS[preset].margins);
}

/** True if `inner` lies completely inside `outer`. */
export function rectInside(inner: Rect, outer: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/** True if the two rectangles share any area (touching edges do not count). */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Inside the preset's safe rectangle and clear of its blocked areas. */
export function rectIsSafe(rect: Rect, preset: SafeZonePresetId = DEFAULT_SAFE_ZONE): boolean {
  return rectInside(rect, safeRect(preset)) && SAFE_ZONE_PRESETS[preset].blocked.every((b) => !rectsOverlap(rect, b));
}

/** Every covered area of a preset (margin bands plus blocked rects), for drawing an overlay. */
export function coveredRects(preset: SafeZonePresetId): Rect[] {
  const { margins: m, blocked } = SAFE_ZONE_PRESETS[preset];
  const middle = FRAME_HEIGHT - m.top - m.bottom;
  return [
    { x: 0, y: 0, width: FRAME_WIDTH, height: m.top },
    { x: 0, y: FRAME_HEIGHT - m.bottom, width: FRAME_WIDTH, height: m.bottom },
    { x: 0, y: m.top, width: m.left, height: middle },
    { x: FRAME_WIDTH - m.right, y: m.top, width: m.right, height: middle },
    ...blocked,
  ];
}

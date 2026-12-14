// Safe zones: areas of the 1080x1920 frame that platform buttons, captions and
// names cover. Text and logos should stay inside the safe rectangle.
//
// UNVERIFIED: these margins are placeholders. They have NOT been measured on
// TikTok, Reels or Shorts. Requirements test T4 (upload and check) must replace
// them. See docs/questions.md, "Safe-zone numbers".

import { FRAME_HEIGHT, FRAME_WIDTH } from './scene';

export type Platform = 'tiktok' | 'reels' | 'shorts';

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

/** UNVERIFIED placeholder margins in pixels at 1080x1920. */
export const SAFE_MARGINS: Readonly<Record<Platform, Readonly<Margins>>> = {
  tiktok: { top: 160, bottom: 480, left: 60, right: 140 },
  reels: { top: 220, bottom: 420, left: 60, right: 120 },
  shorts: { top: 160, bottom: 400, left: 60, right: 140 },
};

export const SAFE_ZONES_VERIFIED = false;

export const PLATFORMS: readonly Platform[] = ['tiktok', 'reels', 'shorts'];

export function marginsToRect(m: Margins, width = FRAME_WIDTH, height = FRAME_HEIGHT): Rect {
  return { x: m.left, y: m.top, width: width - m.left - m.right, height: height - m.top - m.bottom };
}

/** The largest margins of the given platforms, so content is safe on all of them. */
export function combinedMargins(platforms: readonly Platform[] = PLATFORMS): Margins {
  const out: Margins = { top: 0, bottom: 0, left: 0, right: 0 };
  for (const p of platforms) {
    const m = SAFE_MARGINS[p];
    out.top = Math.max(out.top, m.top);
    out.bottom = Math.max(out.bottom, m.bottom);
    out.left = Math.max(out.left, m.left);
    out.right = Math.max(out.right, m.right);
  }
  return out;
}

/** Safe rectangle for one platform, or for all of them when none is given. */
export function safeRect(platform?: Platform): Rect {
  return marginsToRect(platform ? SAFE_MARGINS[platform] : combinedMargins());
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

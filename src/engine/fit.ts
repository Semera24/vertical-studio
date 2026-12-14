// Fitting media into a frame. Pure geometry.

import type { Rect } from './safe-zones';

export interface Focus {
  /** 0 = left edge, 1 = right edge. */
  x: number;
  /** 0 = top edge, 1 = bottom edge. */
  y: number;
}

export const CENTRE: Focus = { x: 0.5, y: 0.5 };

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * The part of a `srcW` x `srcH` source to draw so it covers a `dstW` x `dstH`
 * box without distortion. The crop is placed so `focus` stays as central as the
 * edges allow. `zoom` > 1 crops further in (for camera moves).
 */
export function coverSource(srcW: number, srcH: number, dstW: number, dstH: number, focus: Focus = CENTRE, zoom = 1): Rect {
  const scale = Math.max(dstW / srcW, dstH / srcH) * Math.max(1, zoom);
  const width = dstW / scale;
  const height = dstH / scale;
  const x = clamp01(focus.x) * srcW - width / 2;
  const y = clamp01(focus.y) * srcH - height / 2;
  return {
    x: Math.min(srcW - width, Math.max(0, x)),
    y: Math.min(srcH - height, Math.max(0, y)),
    width,
    height,
  };
}

/** Largest rect with the source's aspect ratio that fits inside `box`, centred. */
export function containRect(srcW: number, srcH: number, box: Rect): Rect {
  const scale = Math.min(box.width / srcW, box.height / srcH);
  const width = srcW * scale;
  const height = srcH * scale;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

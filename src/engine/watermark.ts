// Showcase watermark (requirement F16): drawn on top of the finished frame in
// preview and export when the project's watermark flag is on. Not part of any
// template, so it can always be removed by turning the flag off.

import type { DrawContext } from './context';
import { safeRect } from './safe-zones';

export const WATERMARK = {
  /** Main word, repeated diagonally across the frame. */
  word: 'SAMPLE',
  /** Small label inside the universal safe zone. */
  label: 'Sample video – not for publication',
  alpha: 0.16,
  labelAlpha: 0.75,
  font: '"Noto Sans Ethiopic", sans-serif',
} as const;

/** Rows of the diagonal pattern (x, y centres in frame pixels before rotation). Pure, for tests. */
export function watermarkPositions(width = 1080, height = 1920, step = 420): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  const reach = Math.hypot(width, height);
  const rows = Math.ceil(reach / step) + 1;
  const cols = Math.ceil(reach / (step * 1.6)) + 1;
  for (let r = 0; r < rows; r++) {
    const y = -reach / 2 + r * step;
    // Odd rows shift half a column, so the words do not line up in columns.
    const shift = r % 2 === 0 ? 0 : step * 0.8;
    for (let c = 0; c < cols; c++) out.push({ x: -reach / 2 - step * 0.8 + shift + c * step * 1.6, y });
  }
  return out;
}

export function drawWatermark(ctx: DrawContext, width = 1080, height = 1920): void {
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-Math.PI / 6);
  ctx.globalAlpha = WATERMARK.alpha;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 3;
  ctx.font = `700 120px ${WATERMARK.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of watermarkPositions(width, height)) {
    ctx.strokeText(WATERMARK.word, p.x, p.y);
    ctx.fillText(WATERMARK.word, p.x, p.y);
  }
  ctx.restore();

  // A readable label at the top of the safe zone.
  const safe = safeRect('universal');
  ctx.save();
  ctx.globalAlpha = WATERMARK.labelAlpha;
  ctx.font = `600 34px ${WATERMARK.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const text = WATERMARK.label;
  const w = Math.min(safe.width, ctx.measureText(text).width + 40);
  const x = safe.x + safe.width / 2;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.roundRect(x - w / 2, safe.y + 8, w, 52, 26);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, safe.y + 17, safe.width - 40);
  ctx.restore();
}

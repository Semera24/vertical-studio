// The S1 test scene. A pure function of time: the same t always draws the same
// picture. No Date.now(), no Math.random(), no DOM reads.

export const SCENE_WIDTH = 1080;
export const SCENE_HEIGHT = 1920;
export const SCENE_DURATION_S = 5;

type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function renderScene(ctx: Ctx2D, t: number): void {
  const w = SCENE_WIDTH;
  const h = SCENE_HEIGHT;
  const p = Math.min(Math.max(t / SCENE_DURATION_S, 0), 1);

  // Background gradient whose hue drifts over time.
  const hue = 210 + 60 * p;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, `hsl(${hue}, 60%, 22%)`);
  bg.addColorStop(1, `hsl(${hue + 40}, 60%, 10%)`);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Moving shape: a square that travels top to bottom and spins.
  const size = 260;
  const y = 200 + easeInOutCubic(p) * (h - 400 - size);
  const x = w / 2 + Math.sin(t * Math.PI) * 280;
  ctx.save();
  ctx.translate(x, y + size / 2);
  ctx.rotate(t * Math.PI);
  ctx.fillStyle = '#f5b301';
  ctx.fillRect(-size / 2, -size / 2, size, size);
  ctx.restore();

  // The text, plus a frame counter so dropped or repeated frames are visible.
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 140px system-ui, sans-serif';
  ctx.fillText('Hello 123', w / 2, h / 2);
  ctx.font = '56px system-ui, sans-serif';
  ctx.fillText(`t = ${t.toFixed(3)} s`, w / 2, h / 2 + 150);

  // Progress bar along the bottom.
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(80, h - 120, w - 160, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(80, h - 120, (w - 160) * p, 16);
}

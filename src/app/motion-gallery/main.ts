// Motion gallery: a 2-second looping preview of every motion block, plus a
// live preview of cafe-promo-01 and a real-pixel determinism check.
// Preview timing uses performance.now(); the scenes themselves stay pure.

import { CAPTION_STYLE_LIST, drawCaptions, emptyTrack, type CaptionTrack } from '../../captions';
import type { DrawContext } from '../../engine/context';
import { FRAME_HEIGHT, FRAME_WIDTH, createRunner } from '../../engine/scene';
import { combinedMargins, type Rect } from '../../engine/safe-zones';
import { cameraSource, CAMERA_MOVES, drawTextIn, drawTransition, TEXT_ANIMS, TRANSITIONS, isTransitionId } from '../../motion';
import { manifest, scene } from '../../templates/cafe-promo-01/scene';
import sample from '../../templates/cafe-promo-01/sample/inputs.json';
import { exampleInputs, type MediaHandle, type TemplateInputs } from '../../templates/types';
import { FAMILY, loadFonts } from '../fonts';

const LOOP_S = 2;
const TILE_SCALE = 1 / 6; // 180 x 320 tiles

function el<T extends HTMLElement>(id: string, type: new () => T): T {
  const node = document.getElementById(id);
  if (!(node instanceof type)) throw new Error(`Missing element #${id}`);
  return node;
}

const font = (px: number): string => `700 ${px}px "${FAMILY}", sans-serif`;

// ---- Generated pictures (no files needed) ----------------------------------------

function makePicture(w: number, h: number, hue: number, label: string): OffscreenCanvas {
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, `hsl(${hue}, 55%, 45%)`);
  g.addColorStop(1, `hsl(${hue + 50}, 55%, 25%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 4;
  for (let x = 0; x < w; x += 160) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 160) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(w * 0.3, h * 0.4, Math.min(w, h) * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `700 ${Math.round(h * 0.15)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w / 2, h * 0.7);
  return c;
}

const PICTURE_A = makePicture(1080, 1920, 210, 'A');
const PICTURE_B = makePicture(1080, 1920, 20, 'B');
const LANDSCAPE = makePicture(2400, 1600, 140, 'photo');

function imageHandle(canvas: OffscreenCanvas): MediaHandle {
  return {
    kind: 'image',
    width: canvas.width,
    height: canvas.height,
    draw(ctx, _t, src, dst) {
      ctx.drawImage(canvas, src.x, src.y, src.width, src.height, dst.x, dst.y, dst.width, dst.height);
    },
  };
}

function logoCanvas(): OffscreenCanvas {
  const c = new OffscreenCanvas(400, 400);
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(200, 200, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c0392b';
    ctx.font = '700 150px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SC', 200, 210);
  }
  return c;
}

// ---- Tiles ---------------------------------------------------------------------

interface Tile {
  ctx: CanvasRenderingContext2D;
  draw: (ctx: DrawContext, loopT: number) => void;
}

const tiles: Tile[] = [];

function addTile(parentId: string, label: string, draw: Tile['draw']): void {
  const fig = document.createElement('figure');
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(FRAME_WIDTH * TILE_SCALE);
  canvas.height = Math.round(FRAME_HEIGHT * TILE_SCALE);
  const caption = document.createElement('figcaption');
  caption.textContent = label;
  fig.append(canvas, caption);
  el(parentId, HTMLDivElement).append(fig);
  const ctx = canvas.getContext('2d');
  if (ctx) tiles.push({ ctx, draw });
}

const drawPicture = (ctx: DrawContext, pic: OffscreenCanvas) => ctx.drawImage(pic, 0, 0, FRAME_WIDTH, FRAME_HEIGHT);

for (const t of TRANSITIONS) {
  addTile('transitions', `${t.label} (${t.defaultDuration} s)`, (ctx, loopT) => {
    const start = (LOOP_S - t.defaultDuration) / 2;
    const p = Math.min(1, Math.max(0, (loopT - start) / t.defaultDuration));
    drawTransition(ctx, t.id, p, () => drawPicture(ctx, PICTURE_A), () => drawPicture(ctx, PICTURE_B));
  });
}

for (const a of TEXT_ANIMS) {
  addTile('text', `${a.label} (${a.defaultDuration} s)`, (ctx, loopT) => {
    ctx.fillStyle = '#1f2933';
    ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    const p = Math.min(1, Math.max(0, (loopT - 0.2) / a.defaultDuration));
    ctx.fillStyle = '#ffffff';
    drawTextIn(ctx, a.id, p, 'Selam Cafe', 540, 820, 110, font);
    ctx.fillStyle = '#f5b301';
    drawTextIn(ctx, a.id, p, 'ትኩስ ቡና በየቀኑ', 540, 1040, 90, font);
  });
}

for (const m of CAMERA_MOVES) {
  addTile('camera', m.label, (ctx, loopT) => {
    const src = cameraSource(m.id, loopT / LOOP_S, LANDSCAPE.width, LANDSCAPE.height, FRAME_WIDTH, FRAME_HEIGHT);
    ctx.drawImage(LANDSCAPE, src.x, src.y, src.width, src.height, 0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  });
}

// Captions: one Amharic cue across the 2 s loop, with derived word timings.
const CAPTION_TRACK: CaptionTrack = {
  ...emptyTrack('am'),
  cues: [{ id: 'c1', start: 0, end: LOOP_S, text: 'ሰላም ካፌ፤ ትኩስ ቡና በየቀኑ Coffee 120 ብር' }],
};
for (const style of CAPTION_STYLE_LIST) {
  addTile('captions', style.label, (ctx, loopT) => {
    drawPicture(ctx, PICTURE_A);
    drawCaptions(ctx, CAPTION_TRACK, Math.min(loopT, LOOP_S - 0.001), FAMILY, style.id);
  });
}

// ---- Template preview ----------------------------------------------------------------

const templateCanvas = el('template-canvas', HTMLCanvasElement);
const templateCtx = templateCanvas.getContext('2d');
const scrub = el('scrub', HTMLInputElement);
const playButton = el('play', HTMLButtonElement);
const timeLabel = el('time', HTMLSpanElement);
const headlineInput = el('headline', HTMLInputElement);
const priceInput = el('price', HTMLInputElement);
const phoneInput = el('phone', HTMLInputElement);
const sampleSelect = el('sample', HTMLSelectElement);
const clipsSelect = el('clips', HTMLSelectElement);
const transitionSelect = el('transition', HTMLSelectElement);
const logoBox = el('logo', HTMLInputElement);
const safeBox = el('safe', HTMLInputElement);

for (const t of TRANSITIONS) transitionSelect.add(new Option(t.label, t.id, false, t.id === manifest.transition.id));

const CLIP_PICTURES = [makePicture(1080, 1920, 15, '1'), makePicture(1600, 1200, 200, '2'), makePicture(1080, 1350, 90, '3'), makePicture(1920, 1080, 300, '4')];
const LOGO = logoCanvas();

function currentInputs(): TemplateInputs {
  const inputs = exampleInputs(manifest);
  inputs.text = { headline: headlineInput.value, price: priceInput.value, phone: phoneInput.value };
  const keys = clipsSelect.value === '4' ? ['clip1', 'clip2', 'clip3', 'clip4'] : clipsSelect.value === '2' ? ['clip1', 'clip3'] : [];
  for (const key of keys) {
    const pic = CLIP_PICTURES[Number(key.slice(4)) - 1];
    if (pic) inputs.media[key] = imageHandle(pic);
  }
  if (logoBox.checked) inputs.media['logo'] = imageHandle(LOGO);
  const id = transitionSelect.value;
  if (isTransitionId(id)) inputs.transition = { ...inputs.transition, id };
  return inputs;
}

function drawSafeOverlay(ctx: DrawContext): void {
  ctx.save();
  ctx.fillStyle = 'rgba(255, 0, 80, 0.18)';
  const m = combinedMargins();
  ctx.fillRect(0, 0, FRAME_WIDTH, m.top);
  ctx.fillRect(0, FRAME_HEIGHT - m.bottom, FRAME_WIDTH, m.bottom);
  ctx.fillRect(0, m.top, m.left, FRAME_HEIGHT - m.top - m.bottom);
  ctx.fillRect(FRAME_WIDTH - m.right, m.top, m.right, FRAME_HEIGHT - m.top - m.bottom);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.setLineDash([12, 10]);
  ctx.lineWidth = 3;
  const r: Rect = { x: m.left, y: m.top, width: FRAME_WIDTH - m.left - m.right, height: FRAME_HEIGHT - m.top - m.bottom };
  ctx.strokeRect(r.x, r.y, r.width, r.height);
  ctx.restore();
}

let playing = true;
let templateT = 0;
let last = performance.now();

function drawTemplate(): void {
  if (!templateCtx) return;
  templateCtx.setTransform(templateCanvas.width / FRAME_WIDTH, 0, 0, templateCanvas.height / FRAME_HEIGHT, 0, 0);
  scene.render(templateCtx, templateT, currentInputs());
  if (safeBox.checked) drawSafeOverlay(templateCtx);
  timeLabel.textContent = `${templateT.toFixed(2)} s / ${manifest.format.duration} s`;
}

sampleSelect.addEventListener('change', () => {
  const key = sampleSelect.value;
  const text = key === 'english' ? sample.english : key === 'amharic' ? sample.amharic : key === 'long' ? sample.long : { headline: '', price: '', phone: '' };
  headlineInput.value = text.headline;
  priceInput.value = text.price;
  phoneInput.value = text.phone;
  drawTemplate();
});
scrub.addEventListener('input', () => {
  templateT = Number(scrub.value);
  playing = false;
  playButton.textContent = 'Play';
  drawTemplate();
});
playButton.addEventListener('click', () => {
  playing = !playing;
  playButton.textContent = playing ? 'Pause' : 'Play';
  last = performance.now();
});

// ---- Determinism check on real pixels --------------------------------------------------

function pixelHash(data: Uint8ClampedArray): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i] ?? 0;
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

el('check', HTMLButtonElement).addEventListener('click', () => {
  const out = el('check-result', HTMLDivElement);
  const canvas = new OffscreenCanvas(FRAME_WIDTH, FRAME_HEIGHT);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const runner = createRunner(scene, currentInputs(), { fps: 30, durationS: manifest.format.duration });
  const hashOf = (frame: number): string => {
    ctx.resetTransform();
    ctx.clearRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT);
    runner.draw(ctx, frame);
    return pixelHash(ctx.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT).data);
  };
  const first = hashOf(45);
  const again = hashOf(45);
  hashOf(90);
  const after90 = hashOf(45);
  const ok = first === again && first === after90;
  out.textContent = `frame 45: ${first}, again: ${again}, after frame 90: ${after90} → ${ok ? 'IDENTICAL' : 'DIFFERENT'}`;
  out.style.color = ok ? '#0a7d32' : '#b00020';
});

// ---- Loop ---------------------------------------------------------------------------

const freezeBox = el('freeze', HTMLInputElement);
const freezeT = el('freeze-t', HTMLInputElement);
const freezeLabel = el('freeze-label', HTMLSpanElement);
freezeT.addEventListener('input', () => {
  freezeBox.checked = true;
});

const started = performance.now();
function frame(now: number): void {
  const loopT = freezeBox.checked ? Number(freezeT.value) : ((now - started) / 1000) % LOOP_S;
  freezeLabel.textContent = `${Number(freezeT.value).toFixed(2)} s`;
  for (const tile of tiles) {
    tile.ctx.setTransform(TILE_SCALE, 0, 0, TILE_SCALE, 0, 0);
    tile.draw(tile.ctx, loopT);
  }
  if (playing) {
    templateT = (templateT + (now - last) / 1000) % manifest.format.duration;
    scrub.value = String(templateT);
  }
  last = now;
  drawTemplate();
  requestAnimationFrame(frame);
}

loadFonts().then(
  (faces) => {
    el('fonts', HTMLDivElement).textContent = `Fonts: ${faces.map((f) => `${f.label} ${f.status}`).join(', ')}`;
    requestAnimationFrame(frame);
  },
  (error: unknown) => {
    el('fonts', HTMLDivElement).textContent = `Font loading failed: ${String(error)}`;
    requestAnimationFrame(frame);
  },
);

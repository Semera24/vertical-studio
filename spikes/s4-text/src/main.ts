import { FAMILY, fontChecks, loadFonts, MISSING_FAMILY, type FaceResult } from './fonts';
import { fitBlock, fitSingleLine, graphemes, repeatToLength, segmenterSupports, wrapText, type Measure } from './layout';
import { formatS4Report, type ItemResult, type S4ReportInput } from './report';

const W = 1080;
const H = 1920;

const HEADLINE = 'የኢትዮጵያ ቡና መረጃ በአዲስ አበባ';
const PARAGRAPH_BASE = 'ቡና ከኢትዮጵያ የመጣ ታዋቂ መጠጥ ነው። በየቀኑ ጠዋት ትኩስ ቡና እናቀርባለን። ኑ እና ቀምሱት፤ ዋጋው ተመጣጣኝ ነው።';
const PARAGRAPH = repeatToLength(PARAGRAPH_BASE, 200);
const MIXED_1 = 'ቡና 120 ብር';
const MIXED_2 = 'Coffee 120 ETB ቡና';
const CAPTION = 'በየቀኑ ጠዋት ትኩስ ቡና እናቀርባለን። ኑ እና ቀምሱት';
const LONG_WORD = 'የኢትዮጵያዊነትና'.repeat(4);

// Spike assumption for the platform UI areas, to be replaced by the B1 safe-zone constants.
const SAFE = { top: 160, bottom: 420, left: 60, right: 120 };
const SAFE_TEXT = `top ${SAFE.top}px, bottom ${SAFE.bottom}px, left ${SAFE.left}px, right ${SAFE.right}px kept clear (spike assumption, not yet the B1 constants)`;

function el<T extends HTMLElement>(id: string, type: new () => T): T {
  const node = document.getElementById(id);
  if (!(node instanceof type)) throw new Error(`Missing element #${id}`);
  return node;
}

const statusLabel = el('status', HTMLDivElement);
const fontsTable = el('fonts', HTMLTableElement);
const segmenterLabel = el('segmenter', HTMLParagraphElement);
const itemsTable = el('items', HTMLTableElement);
const saveButton = el('save', HTMLButtonElement);
const pngLink = el('png-link', HTMLAnchorElement);
const pngImage = el('png', HTMLImageElement);
const reportBox = el('report', HTMLTextAreaElement);
const copyButton = el('copy', HTMLButtonElement);
const canvas = el('view', HTMLCanvasElement);
const ctxOrNull = canvas.getContext('2d');
if (!ctxOrNull) throw new Error('No 2D context');
const ctx: CanvasRenderingContext2D = ctxOrNull;

const font = (px: number, weight = 400, family = FAMILY): string => `${weight} ${px}px "${family}"`;

function measurer(weight: number, family = FAMILY): Measure {
  return (text, px) => {
    ctx.font = font(px, weight, family);
    return ctx.measureText(text).width;
  };
}

/** Height of the ink of `lines` drawn at px with line height lh (first ascent + gaps + last descent). */
function inkHeight(lines: readonly string[], px: number, lh: number, weight: number): number {
  if (lines.length === 0) return 0;
  ctx.font = font(px, weight);
  const first = ctx.measureText(lines[0] ?? '');
  const last = ctx.measureText(lines[lines.length - 1] ?? '');
  return first.actualBoundingBoxAscent + (lines.length - 1) * lh + last.actualBoundingBoxDescent;
}

function drawBox(x: number, y: number, w: number, h: number, label: string): void {
  ctx.save();
  ctx.strokeStyle = '#3b6fd8';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);
  ctx.fillStyle = '#3b6fd8';
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 6);
  ctx.restore();
}

/** Draws lines centred vertically in the box; returns the widest measured line. */
function drawLines(lines: readonly string[], x: number, y: number, w: number, h: number, px: number, lh: number, weight: number, align: CanvasTextAlign = 'left'): number {
  ctx.save(); // alignment and font must not leak into later drawing
  ctx.font = font(px, weight);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = align;
  const ink = inkHeight(lines, px, lh, weight);
  const first = ctx.measureText(lines[0] ?? '');
  let baseline = y + (h - ink) / 2 + first.actualBoundingBoxAscent;
  let widest = 0;
  const ax = align === 'center' ? x + w / 2 : x;
  for (const line of lines) {
    ctx.fillText(line, ax, baseline);
    widest = Math.max(widest, ctx.measureText(line).width);
    baseline += lh;
  }
  ctx.restore();
  return widest;
}

function render(): { items: ItemResult[]; fallback: { notoWidth: number; missingWidth: number } } {
  const items: ItemResult[] = [];
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(0, 0, W, H);

  // Platform UI areas (assumed), shaded so it is clear the caption stays out of them.
  ctx.fillStyle = 'rgba(220, 40, 40, 0.10)';
  ctx.fillRect(0, 0, W, SAFE.top);
  ctx.fillRect(0, H - SAFE.bottom, W, SAFE.bottom);
  ctx.fillRect(W - SAFE.right, SAFE.top, SAFE.right, H - SAFE.top - SAFE.bottom);
  ctx.fillStyle = '#b02a2a';
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('app UI zone (assumed)', W / 2, H - SAFE.bottom / 2);
  ctx.fillStyle = '#1d1d1f';
  ctx.textAlign = 'left';

  // Boxes are laid out top to bottom from their measured heights; GAP leaves room for each label.
  const GAP = 45;
  const PAD = 16; // inner padding so text never touches a box edge
  let cursor = SAFE.top + 40;

  // (a) Headline: one line, shrink to fit 900 px.
  {
    const box = { x: 90, y: cursor, w: 900, h: 120 };
    drawBox(box.x, box.y, box.w, box.h, '(a) headline, shrink to fit 900 px');
    const fit = fitSingleLine(HEADLINE, box.w - 2 * PAD, 120, 40, measurer(700));
    ctx.fillStyle = '#1d1d1f';
    const widest = drawLines([fit.text], box.x, box.y, box.w, box.h, fit.fontPx, fit.fontPx * 1.3, 700, 'center');
    items.push({ id: 'a', label: 'Headline', fontPx: fit.fontPx, boxWidth: box.w - 2 * PAD, measuredWidth: widest, inkHeight: inkHeight([fit.text], fit.fontPx, 0, 700), boxHeight: box.h, lines: [fit.text], shrunk: fit.shrunk, truncated: fit.truncated, brokenWords: [], note: `natural width at 120px: ${measurer(700)(HEADLINE, 120).toFixed(1)} px` });
    cursor = box.y + box.h + GAP;
  }

  // (b) Paragraph: wrapped in 700 px.
  {
    const px = 36;
    const lh = Math.round(px * 1.35);
    const r = wrapText(PARAGRAPH, 700 - 2 * PAD, px, measurer(400));
    const box = { x: 190, y: cursor, w: 700, h: r.lines.length * lh + 30 };
    drawBox(box.x, box.y, box.w, box.h, `(b) paragraph, ${graphemes(PARAGRAPH).length} characters, wrapped in 700 px`);
    ctx.fillStyle = '#1d1d1f';
    const widest = drawLines(r.lines, box.x + PAD, box.y, box.w - 2 * PAD, box.h, px, lh, 400);
    items.push({ id: 'b', label: 'Paragraph', fontPx: px, boxWidth: box.w - 2 * PAD, measuredWidth: widest, inkHeight: inkHeight(r.lines, px, lh, 400), boxHeight: box.h, lines: r.lines, shrunk: false, truncated: false, brokenWords: r.brokenWords });
    cursor = box.y + box.h + GAP;
  }

  // (c) Mixed Amharic, numbers and Latin.
  {
    const box = { x: 90, y: cursor, w: 900, h: 150 };
    drawBox(box.x, box.y, box.w, box.h, '(c) mixed Amharic, numbers and Latin');
    const px = 60;
    const lines = [MIXED_1, MIXED_2];
    const fits = lines.map((l) => fitSingleLine(l, box.w - 2 * PAD, px, 30, measurer(700)));
    ctx.fillStyle = '#1d1d1f';
    const widest = drawLines(fits.map((f) => f.text), box.x, box.y, box.w, box.h, px, px * 1.35, 700, 'center');
    items.push({ id: 'c', label: 'Mixed lines', fontPx: px, boxWidth: box.w - 2 * PAD, measuredWidth: widest, inkHeight: inkHeight(lines, px, px * 1.35, 700), boxHeight: box.h, lines: fits.map((f) => f.text), shrunk: fits.some((f) => f.shrunk), truncated: fits.some((f) => f.truncated), brokenWords: [] });
    cursor = box.y + box.h + GAP;
  }

  // (e) A single word wider than the box: raw fillText (overflows) vs the wrapper (splits it).
  {
    const box = { x: 190, y: cursor, w: 700, h: 165 };
    drawBox(box.x, box.y, box.w, box.h, '(e) one long word, 700 px box');
    const px = 44;
    ctx.save();
    ctx.font = font(px, 400);
    ctx.fillStyle = '#b02a2a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(LONG_WORD, box.x + PAD, box.y + 52); // raw: runs past the box edge
    ctx.restore();
    const r = wrapText(LONG_WORD, box.w - 2 * PAD, px, measurer(400));
    ctx.fillStyle = '#1d1d1f';
    ctx.font = font(px, 400);
    r.lines.forEach((line, i) => ctx.fillText(line, box.x + PAD, box.y + 108 + i * px * 1.2));
    const raw = measurer(400)(LONG_WORD, px);
    items.push({ id: 'e', label: 'Long word', fontPx: px, boxWidth: box.w - 2 * PAD, measuredWidth: raw, inkHeight: inkHeight(r.lines, px, px * 1.3, 400) + px * 1.3, boxHeight: box.h, lines: r.lines, shrunk: false, truncated: false, brokenWords: r.brokenWords, note: `red line = plain fillText, ${raw.toFixed(1)} px wide, overflows the box; black lines = wrapper splitting between characters` });
    cursor = box.y + box.h + 30;
  }

  // Missing font family: what a fallback looks like.
  let fallback = { notoWidth: 0, missingWidth: 0 };
  {
    const y = cursor + 10;
    ctx.font = '600 24px system-ui, sans-serif';
    ctx.fillStyle = '#3b6fd8';
    ctx.textAlign = 'left';
    ctx.fillText(`missing font "${MISSING_FAMILY}" → browser fallback:`, 90, y);
    ctx.fillStyle = '#1d1d1f';
    ctx.font = font(48, 400, MISSING_FAMILY);
    ctx.fillText(`${MIXED_1}  (fallback)`, 90, y + 58);
    cursor = y + 80;
    fallback = { notoWidth: measurer(400)(MIXED_1, 48), missingWidth: measurer(400, MISSING_FAMILY)(MIXED_1, 48) };
  }

  // (d) Caption: white text with a dark outline, centred, max 2 lines, above the bottom UI zone.
  {
    const box = { x: SAFE.left + 60, y: H - SAFE.bottom - 160, w: W - 2 * (SAFE.left + 60), h: 150 };
    const overlap = cursor > box.y;
    // Keep it centred on the frame and clear of the right-hand buttons.
    box.w = Math.min(box.w, 2 * (W - SAFE.right - W / 2));
    box.x = W / 2 - box.w / 2;
    ctx.fillStyle = '#7a4b2a'; // stand-in for video behind the caption
    ctx.fillRect(box.x - 40, box.y, box.w + 80, box.h);
    drawBox(box.x, box.y, box.w, box.h, '(d) caption, white with outline, bottom safe zone');
    const px0 = 64;
    const fit = fitBlock(CAPTION, box.w, 2, px0, 36, measurer(700));
    const lh = fit.fontPx * 1.3;
    ctx.save();
    ctx.font = font(fit.fontPx, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.lineWidth = fit.fontPx * 0.16;
    ctx.strokeStyle = '#111111';
    ctx.fillStyle = '#ffffff';
    const ink = inkHeight(fit.lines, fit.fontPx, lh, 700);
    const firstAscent = ctx.measureText(fit.lines[0] ?? '').actualBoundingBoxAscent;
    let baseline = box.y + (box.h - ink) / 2 + firstAscent;
    let widest = 0;
    for (const line of fit.lines) {
      ctx.strokeText(line, W / 2, baseline);
      ctx.fillText(line, W / 2, baseline);
      widest = Math.max(widest, ctx.measureText(line).width);
      baseline += lh;
    }
    ctx.restore();
    items.push({ id: 'd', label: 'Caption', fontPx: fit.fontPx, boxWidth: Math.round(box.w), measuredWidth: widest, inkHeight: ink, boxHeight: box.h, lines: fit.lines, shrunk: fit.shrunk, truncated: fit.truncated, brokenWords: fit.brokenWords, note: `box x ${box.x.toFixed(0)}–${(box.x + box.w).toFixed(0)}, y ${box.y}–${box.y + box.h}; bottom UI zone starts at y ${H - SAFE.bottom}${overlap ? `; OVERLAP: the box above ends at y ${cursor}` : "; no overlap with the boxes above"}` });
  }

  items.sort((a, b) => a.id.localeCompare(b.id));
  return { items, fallback };
}

// ---- Page -------------------------------------------------------------------------

let reportInput: S4ReportInput | null = null;
let pngUrl: string | null = null;

function refreshReport(): void {
  if (reportInput) reportBox.value = formatS4Report(reportInput);
}

function fillTables(faces: FaceResult[], input: S4ReportInput): void {
  fontsTable.replaceChildren();
  for (const f of faces) {
    const row = fontsTable.insertRow();
    row.insertCell().textContent = f.label;
    row.insertCell().textContent = f.status + (f.error ? ` (${f.error})` : '');
  }
  for (const c of input.checks) {
    const row = fontsTable.insertRow();
    row.insertCell().textContent = `fonts.check(${c.query}, "${c.sample}")`;
    row.insertCell().textContent = String(c.result);
  }
  segmenterLabel.textContent = input.segmenterAm
    ? 'Intl.Segmenter supports "am": yes. Lines break between words found by Intl.Segmenter("am").'
    : `Intl.Segmenter supports "am": no${input.segmenterAvailable ? ' (Segmenter exists, but not for "am")' : ' (no Segmenter)'}. Lines break at spaces.`;
  itemsTable.replaceChildren();
  const head = itemsTable.insertRow();
  for (const h of ['Item', 'Font', 'Width / box', 'Lines', 'Changed']) head.insertCell().textContent = h;
  for (const i of input.items) {
    const row = itemsTable.insertRow();
    row.insertCell().textContent = `(${i.id}) ${i.label}`;
    row.insertCell().textContent = `${i.fontPx}px`;
    row.insertCell().textContent = `${i.measuredWidth.toFixed(1)} / ${i.boxWidth}`;
    row.insertCell().textContent = String(i.lines.length);
    row.insertCell().textContent = [i.shrunk ? 'shrunk' : '', i.truncated ? 'truncated' : '', i.brokenWords.length ? 'word split' : ''].filter(Boolean).join(', ') || '-';
  }
}

async function start(): Promise<void> {
  const faces = await loadFonts();
  const failed = faces.filter((f) => f.status !== 'loaded');
  if (failed.length > 0) {
    statusLabel.textContent = `Font failed to load: ${failed.map((f) => f.label).join(', ')}. Text below uses a fallback font.`;
    statusLabel.className = 'error';
  } else {
    statusLabel.textContent = 'Fonts loaded. Canvas drawn.';
  }
  const { items, fallback } = render();
  reportInput = {
    userAgent: navigator.userAgent,
    faces,
    checks: fontChecks(),
    segmenterAm: segmenterSupports('am'),
    segmenterAvailable: typeof Intl.Segmenter === 'function',
    paragraphGraphemes: graphemes(PARAGRAPH).length,
    paragraphCodePoints: Array.from(PARAGRAPH).length,
    fallback,
    safeZone: SAFE_TEXT,
    items,
  };
  fillTables(faces, reportInput);
  refreshReport();
  saveButton.disabled = false;
}

function pngName(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `s4-text-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
}

saveButton.addEventListener('click', () => {
  canvas.toBlob((blob) => {
    if (!blob) {
      statusLabel.textContent = 'Could not create the PNG.';
      return;
    }
    if (pngUrl) URL.revokeObjectURL(pngUrl);
    pngUrl = URL.createObjectURL(blob);
    pngImage.src = pngUrl;
    pngLink.href = pngUrl;
    pngLink.download = pngName(new Date());
    pngLink.textContent = `Download again: ${pngLink.download} (${(blob.size / 1024).toFixed(0)} KB)`;
    pngLink.hidden = false;
    pngLink.click(); // saves to the browser's download folder
  }, 'image/png');
});

copyButton.addEventListener('click', async () => {
  refreshReport();
  try {
    await navigator.clipboard.writeText(reportBox.value);
    copyButton.textContent = 'Copied';
  } catch {
    reportBox.select();
    copyButton.textContent = 'Selected: press Ctrl+C or Cmd+C';
  }
  setTimeout(() => {
    copyButton.textContent = 'Copy report';
  }, 2000);
});

start().catch((e: unknown) => {
  statusLabel.textContent = `Failed: ${String(e)}`;
  statusLabel.className = 'error';
});

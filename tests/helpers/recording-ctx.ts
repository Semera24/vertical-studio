// A fake 2D context that records every draw call together with the current
// style state. Two renders are identical when their logs are identical. It
// implements the engine's DrawContext structurally, so no casts are needed.

import type { DrawContext } from '../../src/engine/context';

function argText(value: unknown): string {
  if (typeof value === 'number') return Object.is(value, -0) ? '0' : String(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (value === undefined) return 'undefined';
  if (value instanceof FakeGradient) return `gradient#${value.id}`;
  return typeof value === 'object' && value !== null ? '[object]' : String(value);
}

class FakeGradient implements CanvasGradient {
  constructor(readonly id: number, private readonly log: string[]) {}
  addColorStop(offset: number, color: string): void {
    this.log.push(`gradient#${this.id}.addColorStop(${offset}, ${color})`);
  }
}

/** Fixed-width text measurement: each UTF-16 unit is half the font size wide. */
function fakeMetrics(text: string, font: string): TextMetrics {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 10);
  const width = text.length * size * 0.5;
  return {
    width,
    actualBoundingBoxLeft: 0,
    actualBoundingBoxRight: width,
    actualBoundingBoxAscent: size * 0.8,
    actualBoundingBoxDescent: size * 0.2,
    fontBoundingBoxAscent: size * 0.9,
    fontBoundingBoxDescent: size * 0.3,
    emHeightAscent: size * 0.8,
    emHeightDescent: size * 0.2,
    alphabeticBaseline: 0,
    hangingBaseline: size * 0.8,
    ideographicBaseline: -size * 0.2,
  };
}

export class RecordingContext implements DrawContext {
  readonly log: string[] = [];
  private gradients = 0;

  fillStyle: string | CanvasGradient | CanvasPattern = '#000000';
  strokeStyle: string | CanvasGradient | CanvasPattern = '#000000';
  lineWidth = 1;
  lineCap: CanvasLineCap = 'butt';
  lineJoin: CanvasLineJoin = 'miter';
  font = '10px sans-serif';
  textAlign: CanvasTextAlign = 'start';
  textBaseline: CanvasTextBaseline = 'alphabetic';
  globalAlpha = 1;
  globalCompositeOperation: GlobalCompositeOperation = 'source-over';
  filter = 'none';
  shadowColor = 'rgba(0, 0, 0, 0)';
  shadowBlur = 0;
  shadowOffsetX = 0;
  shadowOffsetY = 0;
  imageSmoothingEnabled = true;

  private record(name: string, args: readonly unknown[]): void {
    const state = [
      argText(this.fillStyle),
      argText(this.strokeStyle),
      this.lineWidth,
      this.font,
      this.textAlign,
      this.textBaseline,
      this.globalAlpha,
      this.globalCompositeOperation,
      this.filter,
      this.shadowColor,
      this.shadowBlur,
    ].join('|');
    this.log.push(`${name}(${args.map(argText).join(', ')}) {${state}}`);
  }

  save(...a: unknown[]): void { this.record('save', a); }
  restore(...a: unknown[]): void { this.record('restore', a); }
  translate(...a: unknown[]): void { this.record('translate', a); }
  rotate(...a: unknown[]): void { this.record('rotate', a); }
  scale(...a: unknown[]): void { this.record('scale', a); }
  setTransform(...a: unknown[]): void { this.record('setTransform', a); }
  resetTransform(...a: unknown[]): void { this.record('resetTransform', a); }
  clearRect(...a: unknown[]): void { this.record('clearRect', a); }
  fillRect(...a: unknown[]): void { this.record('fillRect', a); }
  strokeRect(...a: unknown[]): void { this.record('strokeRect', a); }
  beginPath(...a: unknown[]): void { this.record('beginPath', a); }
  closePath(...a: unknown[]): void { this.record('closePath', a); }
  moveTo(...a: unknown[]): void { this.record('moveTo', a); }
  lineTo(...a: unknown[]): void { this.record('lineTo', a); }
  arc(...a: unknown[]): void { this.record('arc', a); }
  arcTo(...a: unknown[]): void { this.record('arcTo', a); }
  quadraticCurveTo(...a: unknown[]): void { this.record('quadraticCurveTo', a); }
  bezierCurveTo(...a: unknown[]): void { this.record('bezierCurveTo', a); }
  rect(...a: unknown[]): void { this.record('rect', a); }
  roundRect(...a: unknown[]): void { this.record('roundRect', a); }
  fill(...a: unknown[]): void { this.record('fill', a); }
  stroke(...a: unknown[]): void { this.record('stroke', a); }
  clip(...a: unknown[]): void { this.record('clip', a); }
  fillText(...a: unknown[]): void { this.record('fillText', a); }
  strokeText(...a: unknown[]): void { this.record('strokeText', a); }
  drawImage(...a: unknown[]): void { this.record('drawImage', a); }
  setLineDash(...a: unknown[]): void { this.record('setLineDash', a); }

  measureText(text: string): TextMetrics {
    return fakeMetrics(text, this.font);
  }

  createLinearGradient(...a: unknown[]): CanvasGradient {
    const g = new FakeGradient(++this.gradients, this.log);
    this.record(`createLinearGradient#${g.id}`, a);
    return g;
  }

  createRadialGradient(...a: unknown[]): CanvasGradient {
    const g = new FakeGradient(++this.gradients, this.log);
    this.record(`createRadialGradient#${g.id}`, a);
    return g;
  }
}

/** A short, stable fingerprint of a log (FNV-1a over the joined text). */
export function logHash(log: readonly string[]): string {
  let h = 0x811c9dc5;
  const text = log.join('\n');
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

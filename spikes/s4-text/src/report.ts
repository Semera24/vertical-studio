// Plain-text report for the S4 spike. Pure, so the format is tested.

export interface ItemResult {
  id: string;
  label: string;
  fontPx: number;
  boxWidth: number;
  /** Widest measured line, in px. */
  measuredWidth: number;
  /** Ink height of the drawn block vs the box height. */
  inkHeight: number;
  boxHeight: number;
  lines: string[];
  shrunk: boolean;
  truncated: boolean;
  brokenWords: string[];
  note?: string;
}

export interface S4ReportInput {
  userAgent: string;
  faces: ReadonlyArray<{ label: string; status: string; error: string | null; ms: number }>;
  checks: ReadonlyArray<{ query: string; sample: string; result: boolean }>;
  segmenterAm: boolean;
  segmenterAvailable: boolean;
  paragraphGraphemes: number;
  paragraphCodePoints: number;
  fallback: { notoWidth: number; missingWidth: number } | null;
  safeZone: string;
  items: readonly ItemResult[];
}

export function formatS4Report(r: S4ReportInput): string {
  const out: string[] = [];
  const add = (s = ''): void => {
    out.push(s);
  };
  add('S4 Amharic text proof report');
  add();
  add(`User agent: ${r.userAgent}`);
  add();
  add('## Fonts (Noto Sans Ethiopic from @fontsource/noto-sans-ethiopic, SIL OFL 1.1)');
  for (const f of r.faces) add(`${f.label}: ${f.status}${f.error ? ` (${f.error})` : ''}, ${f.ms.toFixed(0)} ms`);
  add('document.fonts.check:');
  for (const c of r.checks) add(`  ${c.query} with "${c.sample}": ${c.result}`);
  add('  (check() returns true for a family with no registered faces, so "true" for the missing family is expected and not proof it exists)');
  if (r.fallback) {
    add(`Missing-family fallback: "ቡና 120 ብር" measured ${r.fallback.missingWidth.toFixed(1)} px vs ${r.fallback.notoWidth.toFixed(1)} px in Noto (different widths = a different system font was used)`);
  }
  add();
  add('## Line breaking');
  add(`Intl.Segmenter available: ${r.segmenterAvailable ? 'yes' : 'no'}; supports "am": ${r.segmenterAm ? 'yes' : 'no'}`);
  add(`Method: ${r.segmenterAm ? 'Intl.Segmenter("am", word) units; breaks only after spaces or ፡' : 'split on spaces'}`);
  add(`Paragraph length: ${r.paragraphGraphemes} graphemes, ${r.paragraphCodePoints} code points`);
  add(`Safe zone used for the caption: ${r.safeZone}`);
  add();
  add('## Items (widths measured with canvas measureText; text area = box minus 16 px padding each side)');
  for (const i of r.items) {
    const flags = [i.shrunk ? 'SHRUNK' : null, i.truncated ? 'TRUNCATED' : null, i.brokenWords.length > 0 ? 'WORD BROKEN' : null]
      .filter((f) => f !== null)
      .join(', ');
    add(`(${i.id}) ${i.label}`);
    add(`  font ${i.fontPx}px, widest line ${i.measuredWidth.toFixed(1)} px of ${i.boxWidth} px text area, ink height ${i.inkHeight.toFixed(0)} of ${i.boxHeight} px${flags ? `, ${flags}` : ''}`);
    if (i.brokenWords.length > 0) add(`  broken: ${i.brokenWords.join(' | ')}`);
    if (i.note) add(`  note: ${i.note}`);
    i.lines.forEach((line, n) => add(`  line ${n + 1}: ${line}`));
  }
  const changed = r.items.filter((i) => i.shrunk || i.truncated || i.brokenWords.length > 0);
  add();
  add('## Shrunk or truncated');
  if (changed.length === 0) add('none');
  for (const i of changed) {
    add(`(${i.id}) ${[i.shrunk ? `shrunk to ${i.fontPx}px` : '', i.truncated ? 'truncated with …' : '', i.brokenWords.length ? 'long word split' : ''].filter(Boolean).join(', ')}`);
  }
  return out.join('\n');
}

/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collectManifestDoc, manifestDocMarkdown } from '../src/templates/manifest-doc';

const DOC = fileURLToPath(new URL('../docs/manifest.md', import.meta.url));

describe('docs/manifest.md (Q12)', () => {
  const doc = collectManifestDoc();
  const all = [...doc.top, ...doc.slots.flatMap((s) => s.rows)];

  it('documents every top-level field and every slot kind', () => {
    const top = doc.top.map((r) => r.path);
    for (const f of ['id', 'name', 'tags', 'format', 'format.width', 'format.duration', 'slots', 'theme', 'theme.primary', 'transition', 'transition.id', 'music.duckUnderVoice', 'captions.style']) {
      expect(top).toContain(f);
    }
    expect(doc.slots.map((s) => s.kind)).toEqual(['media', 'image', 'text']);
    const text = doc.slots.find((s) => s.kind === 'text')?.rows.map((r) => r.path) ?? [];
    for (const f of ['key', 'type', 'lang', 'maxChars', 'fit', 'fit.width', 'fit.maxLines', 'fit.minPx', 'fit.maxPx', 'fit.wordSplit', 'fit.overflow', 'example', 'required']) {
      expect(text).toContain(`slots[text].${f}`);
    }
  });

  it('records required flags and defaults from the schema', () => {
    const row = (p: string) => all.find((r) => r.path === p);
    expect(row('id')?.required).toBe(true);
    expect(row('tags')?.required).toBe(false);
    expect(row('tags')?.default).toEqual([]);
    expect(row('transition')?.default).toEqual({ id: 'crossfade', duration: 0.4 });
    expect(row('captions.style')?.default).toBe('bold-bottom');
    expect(row('slots[text].fit')?.required).toBe(true);
    expect(row('slots[text].fit.overflow')?.default).toBe('truncate');
    expect(row('slots[media].required')?.default).toBe(false);
    expect(row('format.width')?.type).toBe('literal 1080');
  });

  it('gives every leaf field an example and a description', () => {
    const leaves = all.filter((r) => r.type !== 'object' && r.path !== 'slots');
    for (const r of leaves) {
      expect(r.example, r.path).not.toBeUndefined();
      expect(r.description, r.path).not.toBe('');
    }
  });

  it('docs/manifest.md matches the schema (run `npm run docs:manifest` to update)', () => {
    const expected = manifestDocMarkdown();
    if (process.env.UPDATE_DOCS === '1') writeFileSync(DOC, expected, 'utf8');
    expect(existsSync(DOC), 'docs/manifest.md is missing: run npm run docs:manifest').toBe(true);
    expect(readFileSync(DOC, 'utf8').replace(/\r\n/g, '\n')).toBe(expected);
  });
});

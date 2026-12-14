// Builds docs/manifest.md from the manifest zod schema, so the document can never
// drift from the code (the schema is the source of truth, docs/questions.md #3).
// tests/manifest-doc.test.ts fails when docs/manifest.md is stale; run
// `npm run docs:manifest` to rewrite it.

import * as z from 'zod';
import { manifestSchema } from './manifest';
import cafeManifest from './cafe-promo-01/manifest.json';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

function isObject(v: unknown): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function obj(v: unknown): JsonObject {
  return isObject(v) ? v : {};
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** Examples for fields that cafe-promo-01 does not use. */
const FALLBACK_EXAMPLES: Record<string, Json> = {
  'slots[media].label': 'Opening clip',
  'slots[image].label': 'Logo',
  'slots[image].required': true,
  'slots[media].required': true,
  'slots[text].label': 'Headline',
  'slots[text].required': false,
  'slots[text].pattern': 'phone',
  'theme.secondary': '#f5b301',
  // From event-recap-01 (cafe-promo-01 has a fixed length).
  'format.variable.minDuration': 30,
  'format.variable.fixedS': 6,
  'format.variable.perClipS': 2.5,
};

// Largest safe integer: zod writes it as the maximum of .int(); not a real limit.
const NO_LIMIT = Number.MAX_SAFE_INTEGER;

export type FieldRow = {
  path: string;
  type: string;
  required: boolean;
  default?: unknown;
  constraints: string;
  example?: unknown;
  description: string;
};

function typeOf(s: JsonObject): string {
  if ('const' in s) return `literal ${JSON.stringify(s.const)}`;
  const en = s.enum;
  if (Array.isArray(en)) return en.map((x) => JSON.stringify(x)).join(' \\| ');
  const any = s.anyOf ?? s.oneOf;
  if (Array.isArray(any)) return any.map((x) => typeOf(obj(x))).join(' \\| ');
  if (s.type === 'array') return `array of ${typeOf(obj(s.items))}`;
  const kind = obj(obj(s.properties).type).const;
  if (s.type === 'object' && typeof kind === 'string') return `${kind} slot`;
  return typeof s.type === 'string' ? s.type : 'any';
}

function constraintsOf(s: JsonObject): string {
  const out: string[] = [];
  const num = (k: string) => (typeof s[k] === 'number' ? Number(s[k]) : undefined);
  const min = num('minimum');
  const max = num('maximum');
  const exMin = num('exclusiveMinimum');
  if (exMin !== undefined) out.push(`> ${exMin}`);
  if (min !== undefined) out.push(`≥ ${min}`);
  if (max !== undefined && max !== NO_LIMIT) out.push(`≤ ${max}`);
  const minLen = num('minLength');
  if (minLen !== undefined) out.push(`length ≥ ${minLen}`);
  const minItems = num('minItems');
  if (minItems !== undefined) out.push(`at least ${minItems} item${minItems === 1 ? '' : 's'}`);
  if (typeof s.pattern === 'string') out.push(`matches \`${s.pattern}\``);
  if (s.additionalProperties === false) out.push('no other keys');
  const items = obj(s.items);
  if (s.type === 'array' && typeof items.minLength === 'number') out.push(`items length ≥ ${items.minLength}`);
  // Strings, arrays and numbers that allow null.
  const any = s.anyOf;
  if (Array.isArray(any)) {
    const parts = any.map((x) => constraintsOf(obj(x))).filter(Boolean);
    out.push(...parts);
  }
  return out.join(', ');
}

function lookup(value: unknown, parts: string[]): unknown {
  let cur: unknown = value;
  for (const p of parts) {
    if (!isObject(cur) || !(p in cur)) return undefined;
    cur = cur[p];
  }
  return cur;
}

function exampleFor(path: string, sourceParts: string[], source: unknown): unknown {
  const found = lookup(source, sourceParts);
  return found !== undefined ? found : FALLBACK_EXAMPLES[path];
}

/** Walks an object schema; `source` gives examples (part of a real manifest). */
function walk(schema: JsonObject, prefix: string, source: unknown, sourceParts: string[], rows: FieldRow[]): void {
  const props = obj(schema.properties);
  const required = new Set(strings(schema.required));
  for (const [key, raw] of Object.entries(props)) {
    const s = obj(raw);
    const path = prefix ? `${prefix}.${key}` : key;
    const parts = [...sourceParts, key];
    const row: FieldRow = {
      path,
      type: typeOf(s),
      required: required.has(key),
      constraints: constraintsOf(s),
      description: typeof s.description === 'string' ? s.description : '',
    };
    if ('default' in s && s.default !== undefined) row.default = s.default;
    if (s.type !== 'object' && !(s.type === 'array' && isObject(s.items) && 'oneOf' in s.items)) {
      const ex = exampleFor(path, parts, source);
      if (ex !== undefined) row.example = ex;
    }
    rows.push(row);
    if (s.type === 'object') walk(s, path, source, parts, rows);
  }
}

export type SlotSection = { kind: string; description: string; rows: FieldRow[] };

export type ManifestDoc = { top: FieldRow[]; slots: SlotSection[] };

export function manifestJsonSchema(): JsonObject {
  return obj(JSON.parse(JSON.stringify(z.toJSONSchema(manifestSchema, { io: 'input', reused: 'inline' }))));
}

export function collectManifestDoc(): ManifestDoc {
  const schema = manifestJsonSchema();
  const top: FieldRow[] = [];
  walk(schema, '', cafeManifest, [], top);
  const slotsSchema = obj(obj(schema.properties).slots);
  const variants = obj(slotsSchema.items).oneOf;
  const slots: SlotSection[] = [];
  for (const raw of Array.isArray(variants) ? variants : []) {
    const v = obj(raw);
    const typeProp = obj(obj(v.properties).type);
    const kind = typeof typeProp.const === 'string' ? typeProp.const : '?';
    const sample = cafeManifest.slots.find((s) => s.type === kind);
    const rows: FieldRow[] = [];
    walk(v, `slots[${kind}]`, sample, [], rows);
    slots.push({ kind, description: typeof typeProp.description === 'string' ? typeProp.description : '', rows });
  }
  return { top, slots };
}

function cell(v: unknown): string {
  if (v === undefined) return '—';
  return `\`${JSON.stringify(v).replace(/\|/g, '\\|')}\``;
}

function table(rows: FieldRow[]): string {
  const head = '| Field | Type | Required | Default | Constraints | Example | Meaning |\n|---|---|---|---|---|---|---|';
  const body = rows.map((r) =>
    [
      `\`${r.path}\``,
      r.type,
      r.required ? 'yes' : 'no',
      cell(r.default),
      r.constraints || '—',
      cell(r.example),
      r.description || '—',
    ].join(' | '),
  );
  return [head, ...body.map((b) => `| ${b} |`)].join('\n');
}

/** The full text of docs/manifest.md. */
export function manifestDocMarkdown(): string {
  const doc = collectManifestDoc();
  const parts = [
    '# Template manifest reference',
    '',
    '<!-- Generated from src/templates/manifest.ts by src/templates/manifest-doc.ts. Do not edit by hand: run `npm run docs:manifest`. -->',
    '',
    'Every template folder has a `manifest.json`. The zod schema in',
    '`src/templates/manifest.ts` is the source of truth; this page is generated from it.',
    'Examples come from `src/templates/cafe-promo-01/manifest.json` where that template',
    'uses the field. "Required: no" with a default means the default is filled in when',
    'the field is left out.',
    '',
    'Rules the table cannot show:',
    '',
    '- Slot keys must be unique within a manifest.',
    '- In a text slot, `fit.minPx` must not be larger than `fit.maxPx`.',
    '',
    '## Top-level fields',
    '',
    table(doc.top),
    '',
    '## Slots',
    '',
    '`slots` is a list. Each slot is one of the kinds below, chosen by its `type` field.',
  ];
  for (const s of doc.slots) {
    parts.push('', `### \`${s.kind}\` slot`, '', s.description, '', table(s.rows));
  }
  return parts.join('\n') + '\n';
}

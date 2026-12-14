// Template registry: every folder src/templates/<id>/ with a manifest.json and
// a scene.ts that exports `scene`. Adding a template is adding a folder.

import { parseManifest, type Manifest } from './manifest';
import type { TemplateScene } from './types';

export interface TemplateEntry {
  manifest: Manifest;
  scene: TemplateScene;
}

export interface Registry {
  templates: Map<string, TemplateEntry>;
  /** One line per template that failed to load. A broken template never stops the others. */
  errors: string[];
}

function isTemplateScene(value: unknown): value is TemplateScene {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'render' in value &&
    typeof value.render === 'function'
  );
}

/** "./cafe-promo-01/manifest.json" -> "cafe-promo-01". */
export function folderOf(path: string): string | null {
  const m = /(?:^|\/)([^/]+)\/(?:manifest\.json|scene\.ts)$/.exec(path.replace(/\\/g, '/'));
  return m?.[1] ?? null;
}

/** Pure core: pairs manifests with scene modules by folder name and validates both. */
export function buildRegistry(manifests: Record<string, unknown>, sceneModules: Record<string, unknown>): Registry {
  const templates = new Map<string, TemplateEntry>();
  const errors: string[] = [];
  const scenesByFolder = new Map<string, unknown>();
  for (const [path, mod] of Object.entries(sceneModules)) {
    const folder = folderOf(path);
    if (folder) scenesByFolder.set(folder, mod);
  }

  for (const [path, json] of Object.entries(manifests)) {
    const folder = folderOf(path);
    if (!folder) continue;
    const parsed = parseManifest(json);
    if (!parsed.ok) {
      errors.push(`${folder}: invalid manifest.json\n${parsed.error}`);
      continue;
    }
    if (parsed.manifest.id !== folder) {
      errors.push(`${folder}: manifest id "${parsed.manifest.id}" does not match its folder name`);
      continue;
    }
    const mod = scenesByFolder.get(folder);
    const scene = typeof mod === 'object' && mod !== null && 'scene' in mod ? mod.scene : undefined;
    if (!isTemplateScene(scene)) {
      errors.push(`${folder}: scene.ts must export \`scene\` with an id and a render(ctx, t, inputs) function`);
      continue;
    }
    templates.set(folder, { manifest: parsed.manifest, scene });
  }
  for (const folder of scenesByFolder.keys()) {
    if (!templates.has(folder) && !errors.some((e) => e.startsWith(`${folder}:`))) {
      errors.push(`${folder}: scene.ts has no manifest.json next to it`);
    }
  }
  return { templates, errors };
}

/** Loads every template bundled with the app (Vite glob import, resolved at build time). */
export function loadRegistry(): Registry {
  const manifests = import.meta.glob<unknown>('./*/manifest.json', { eager: true, import: 'default' });
  const scenes = import.meta.glob<unknown>('./*/scene.ts', { eager: true });
  return buildRegistry(manifests, scenes);
}

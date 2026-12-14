// Brand kits (task B9, requirement F11): one per client, saved next to the
// projects and reused. A new project for the same client is prefilled from it.
//
// Stored as brand-kits/<id>/kit.json plus the logo file brand-kits/<id>/logo.<ext>,
// with brand-kits/index.json listing the ids (OPFS has no cheap listing that
// also works for a plain folder fake in tests).

import * as z from 'zod';
import type { Manifest } from '../templates/manifest';
import { PROJECT_VERSION, type Project } from '../project/schema';

/**
 * Font families bundled with the app (src/app/fonts.ts loads them). Only one
 * family ships today; a kit may only pick from this list, so text always renders
 * with a font that is really there, offline.
 */
export const BUNDLED_FONT_FAMILIES = ['Noto Sans Ethiopic'] as const;
export type BundledFont = (typeof BUNDLED_FONT_FAMILIES)[number];

export const KIT_VERSION = 1;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Colours are written #rrggbb.');

export const brandKitFileSchema = z.strictObject({
  version: z.literal(KIT_VERSION),
  id: z.string().regex(/^[a-z0-9-]{1,64}$/),
  clientName: z.string().trim().min(1, 'The client name is required.').max(80),
  primary: hex,
  secondary: hex.optional(),
  font: z.enum(BUNDLED_FONT_FAMILIES),
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(120).optional(),
  /** File name of the logo inside the kit folder, e.g. "logo.png". */
  logo: z.strictObject({ file: z.string().regex(/^logo\.(png|jpg|jpeg|webp|svg)$/), originalName: z.string(), type: z.string() }).optional(),
  createdAt: z.iso.datetime().optional(),
  updatedAt: z.iso.datetime().optional(),
});

export type BrandKitFile = z.infer<typeof brandKitFileSchema>;

/** What the brand-kit form edits (no id or dates). */
export interface KitDraft {
  clientName: string;
  primary: string;
  secondary?: string;
  font: string;
  phone?: string;
  address?: string;
}

export const DEFAULT_DRAFT: KitDraft = { clientName: '', primary: '#c0392b', secondary: '#f5e6d3', font: 'Noto Sans Ethiopic', phone: '', address: '' };

/** Problems with a draft, by field. Empty = valid. */
export function validateDraft(d: KitDraft): Partial<Record<keyof KitDraft, string>> {
  const out: Partial<Record<keyof KitDraft, string>> = {};
  if (d.clientName.trim() === '') out.clientName = 'Enter the client name.';
  else if (d.clientName.trim().length > 80) out.clientName = 'Keep the client name under 80 characters.';
  if (!/^#[0-9a-fA-F]{6}$/.test(d.primary)) out.primary = 'Pick a colour (#rrggbb).';
  if (d.secondary && !/^#[0-9a-fA-F]{6}$/.test(d.secondary)) out.secondary = 'Pick a colour (#rrggbb).';
  if (!BUNDLED_FONT_FAMILIES.some((f) => f === d.font)) out.font = `Pick one of the bundled fonts: ${BUNDLED_FONT_FAMILIES.join(', ')}.`;
  if (d.phone && !/^[+0-9][0-9 ()/-]{2,39}$/.test(d.phone.trim())) out.phone = 'Use digits, spaces, +, -, ( ) and / only.';
  if (d.address && d.address.trim().length > 120) out.address = 'Keep the address under 120 characters.';
  return out;
}

/** "Selam Café & Bakery" -> "selam-cafe-bakery"; non-Latin names get "kit". Unique against `taken`. */
export function kitIdFor(clientName: string, taken: ReadonlySet<string>): string {
  const base =
    clientName
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'kit';
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

export function logoFileName(originalName: string, type: string): string {
  const fromName = /\.([a-z0-9]+)$/i.exec(originalName)?.[1]?.toLowerCase();
  const fromType = type.split('/')[1]?.replace('svg+xml', 'svg');
  const ext = [fromName, fromType].find((e) => e !== undefined && ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(e)) ?? 'png';
  return `logo.${ext}`;
}

/** Turns a valid draft into the stored kit. Throws with the first problem if the draft is invalid. */
export function draftToKit(d: KitDraft, id: string, now: Date, logo?: BrandKitFile['logo'], createdAt?: string): BrandKitFile {
  const problems = Object.values(validateDraft(d));
  if (problems.length > 0) throw new Error(problems[0]);
  const blankToUndef = (s: string | undefined) => (s && s.trim() !== '' ? s.trim() : undefined);
  const kit: BrandKitFile = {
    version: KIT_VERSION,
    id,
    clientName: d.clientName.trim(),
    primary: d.primary.toLowerCase(),
    font: 'Noto Sans Ethiopic',
    createdAt: createdAt ?? now.toISOString(),
    updatedAt: now.toISOString(),
  };
  const font = BUNDLED_FONT_FAMILIES.find((f) => f === d.font);
  if (font) kit.font = font;
  const secondary = blankToUndef(d.secondary);
  if (secondary) kit.secondary = secondary.toLowerCase();
  const phone = blankToUndef(d.phone);
  if (phone) kit.phone = phone;
  const address = blankToUndef(d.address);
  if (address) kit.address = address;
  if (logo) kit.logo = logo;
  return kit;
}

export function kitToDraft(kit: BrandKitFile): KitDraft {
  return { clientName: kit.clientName, primary: kit.primary, secondary: kit.secondary ?? '', font: kit.font, phone: kit.phone ?? '', address: kit.address ?? '' };
}

// ---- Prefill ------------------------------------------------------------------

/** Media id the brand logo gets inside a project. */
export const BRAND_LOGO_MEDIA_ID = 'brand-logo';

/**
 * Prefill rule (explicit, tested):
 *  - project.brand gets the client name, colours, font, phone, address and the logo;
 *  - the logo becomes a project media item and fills an image slot with key "logo";
 *  - a text slot with pattern "phone" (or key "phone") gets the phone number;
 *  - a text slot whose key is "address" gets the address line;
 *  - a text slot whose key is "businessName" or "clientName" gets the client name.
 * Headlines and prices are left for the operator: the client name is not always
 * the right headline. Nothing is filled when the kit has no value for it.
 */
export function projectFromKit(kit: BrandKitFile | null, manifest: Manifest, projectName: string): Project {
  const project: Project = { version: PROJECT_VERSION, name: projectName.trim() || kit?.clientName || 'New project', templateId: manifest.id, media: [], slots: {} };
  if (!kit) return project;
  const brand: NonNullable<Project['brand']> = { name: kit.clientName, primary: kit.primary, font: kit.font, kitId: kit.id };
  if (kit.secondary) brand.secondary = kit.secondary;
  if (kit.phone) brand.phone = kit.phone;
  if (kit.address) brand.address = kit.address;
  if (kit.logo) {
    brand.logoMediaId = BRAND_LOGO_MEDIA_ID;
    project.media.push({ id: BRAND_LOGO_MEDIA_ID, path: `media/brand-${kit.logo.file}`, kind: 'image', originalName: kit.logo.originalName });
  }
  project.brand = brand;
  for (const slot of manifest.slots) {
    if (slot.type === 'image' && slot.key === 'logo' && kit.logo) project.slots[slot.key] = { kind: 'media', mediaId: BRAND_LOGO_MEDIA_ID };
    if (slot.type !== 'text') continue;
    const isPhone = slot.pattern === 'phone' || slot.key === 'phone';
    if (isPhone && kit.phone) project.slots[slot.key] = { kind: 'text', value: kit.phone };
    else if (slot.key === 'address' && kit.address) project.slots[slot.key] = { kind: 'text', value: kit.address };
    else if ((slot.key === 'businessName' || slot.key === 'clientName') && kit.clientName) project.slots[slot.key] = { kind: 'text', value: kit.clientName };
  }
  return project;
}

/** The kit a project was made from, when it is still in the library. */
export function kitOfProject(project: Project, kits: readonly BrandKitFile[]): BrandKitFile | null {
  const id = project.brand?.kitId;
  return id ? (kits.find((k) => k.id === id) ?? null) : null;
}

// ---- Library ------------------------------------------------------------------

/** Where kits are kept: text files plus the logo bytes. The app uses OPFS; tests use memory. */
export interface KitStore {
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  readBlob(path: string): Promise<Blob>;
  writeBlob(path: string, data: Blob): Promise<void>;
  remove(path: string): Promise<void>;
}

const INDEX = 'brand-kits/index.json';
const indexSchema = z.strictObject({ version: z.literal(1), ids: z.array(z.string()) });

export class BrandKitLibrary {
  constructor(
    private readonly store: KitStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async ids(): Promise<string[]> {
    if (!(await this.store.exists(INDEX))) return [];
    const parsed = indexSchema.safeParse(JSON.parse(await this.store.readText(INDEX)));
    return parsed.success ? parsed.data.ids : [];
  }

  /** Every readable kit, sorted by client name. A broken kit file is skipped and reported. */
  async list(): Promise<{ kits: BrandKitFile[]; errors: string[] }> {
    const kits: BrandKitFile[] = [];
    const errors: string[] = [];
    for (const id of await this.ids()) {
      try {
        const r = brandKitFileSchema.safeParse(JSON.parse(await this.store.readText(`brand-kits/${id}/kit.json`)));
        if (r.success) kits.push(r.data);
        else errors.push(`Brand kit "${id}" could not be read: ${r.error.issues[0]?.message ?? 'invalid'}`);
      } catch (e) {
        errors.push(`Brand kit "${id}" could not be read: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    kits.sort((a, b) => a.clientName.localeCompare(b.clientName));
    return { kits, errors };
  }

  /** Creates a kit (no id) or updates one (with id). A new logo replaces the old one; `logo: null` removes it. */
  async save(draft: KitDraft, options: { id?: string; logo?: File | null } = {}): Promise<BrandKitFile> {
    const ids = await this.ids();
    const id = options.id ?? kitIdFor(draft.clientName, new Set(ids));
    const folder = `brand-kits/${id}`;
    let previous: BrandKitFile | undefined;
    if (options.id && (await this.store.exists(`${folder}/kit.json`))) {
      const r = brandKitFileSchema.safeParse(JSON.parse(await this.store.readText(`${folder}/kit.json`)));
      if (r.success) previous = r.data;
    }
    let logo = previous?.logo;
    if (options.logo === null) {
      if (logo) await this.store.remove(`${folder}/${logo.file}`);
      logo = undefined;
    } else if (options.logo) {
      if (logo) await this.store.remove(`${folder}/${logo.file}`);
      const file = logoFileName(options.logo.name, options.logo.type);
      await this.store.writeBlob(`${folder}/${file}`, options.logo);
      logo = { file, originalName: options.logo.name, type: options.logo.type || 'image/png' };
    }
    const kit = draftToKit(draft, id, this.now(), logo, previous?.createdAt);
    await this.store.writeText(`${folder}/kit.json`, `${JSON.stringify(kit, null, 2)}\n`);
    if (!ids.includes(id)) await this.store.writeText(INDEX, `${JSON.stringify({ version: 1, ids: [...ids, id] }, null, 2)}\n`);
    return kit;
  }

  /** The logo as a File, ready to import into a project; null when the kit has none or it is missing. */
  async logoFile(kit: BrandKitFile): Promise<File | null> {
    if (!kit.logo) return null;
    const path = `brand-kits/${kit.id}/${kit.logo.file}`;
    if (!(await this.store.exists(path))) return null;
    const blob = await this.store.readBlob(path);
    return new File([blob], kit.logo.originalName, { type: kit.logo.type });
  }

  async remove(id: string): Promise<void> {
    const ids = await this.ids();
    await this.store.remove(`brand-kits/${id}`);
    await this.store.writeText(INDEX, `${JSON.stringify({ version: 1, ids: ids.filter((x) => x !== id) }, null, 2)}\n`);
  }
}

/** In-memory KitStore for tests. */
export class MemoryKitStore implements KitStore {
  readonly files = new Map<string, Blob | string>();
  async readText(path: string): Promise<string> {
    const v = this.files.get(path);
    if (v === undefined) throw new Error(`File not found: ${path}`);
    return typeof v === 'string' ? v : v.text();
  }
  async writeText(path: string, text: string): Promise<void> {
    this.files.set(path, text);
  }
  async exists(path: string): Promise<boolean> {
    return this.files.has(path);
  }
  async readBlob(path: string): Promise<Blob> {
    const v = this.files.get(path);
    if (v === undefined) throw new Error(`File not found: ${path}`);
    return typeof v === 'string' ? new Blob([v]) : v;
  }
  async writeBlob(path: string, data: Blob): Promise<void> {
    this.files.set(path, data);
  }
  async remove(path: string): Promise<void> {
    for (const k of [...this.files.keys()]) if (k === path || k.startsWith(`${path}/`)) this.files.delete(k);
  }
}

// Showcase mode (task B10, F14, F16): from a logo, up to three photos, a business
// name and a phone number, build a draft project with no further edits. The
// draft carries a watermark that the operator can turn off.

import { CAMERA_IDS, type CameraMoveId } from '../motion/camera';
import { PROJECT_VERSION, type Project } from '../project/schema';
import { mediaSlots, type Manifest } from '../templates/manifest';

export const MAX_SHOWCASE_PHOTOS = 3;

export interface ShowcaseRequest {
  businessName: string;
  phone: string;
  /** Use-case tag asked for, e.g. "restaurant", "clinic". Empty = no preference. */
  tag: string;
  /** Media ids the caller has registered for the files (logo optional, 0–3 photos). */
  logo?: { id: string; name: string } | null;
  photos: ReadonlyArray<{ id: string; name: string }>;
  /** Primary colour; default is the template's own. */
  primary?: string;
}

export interface TemplateChoice {
  manifest: Manifest;
  /** Why this one, in plain words (shown and logged). */
  reason: string;
}

/** What a template needs to be usable for a showcase: a name, a phone and at least one photo slot. */
export function showcaseEligible(m: Manifest): boolean {
  return nameSlotKey(m) !== null && phoneSlotKey(m) !== null && photoSlotKeys(m).length > 0;
}

/** Text slot that gets the business name: "businessName", "clientName", else "headline". */
export function nameSlotKey(m: Manifest): string | null {
  for (const key of ['businessName', 'clientName', 'headline']) if (m.slots.some((s) => s.type === 'text' && s.key === key)) return key;
  return null;
}

export function phoneSlotKey(m: Manifest): string | null {
  return m.slots.find((s) => s.type === 'text' && (s.pattern === 'phone' || s.key === 'phone'))?.key ?? null;
}

/** Media slots that take a photo, in manifest order. */
export function photoSlotKeys(m: Manifest): string[] {
  return mediaSlots(m)
    .filter((s) => s.accepts.includes('image'))
    .map((s) => s.key);
}

/**
 * The matching rule (explicit, tested):
 *  1. Only templates that are showcase-eligible (name, phone and photo slots).
 *  2. Prefer templates whose tags include the asked tag (case-insensitive).
 *     A template tagged "showcase" wins a tie.
 *  3. Then the shortest video (a showcase should be quick to watch).
 *  4. Then the template id, alphabetically, so the choice is stable.
 * If no eligible template has the tag, the best eligible one is used and the
 * reason says the tag was not found. Null when no template is eligible.
 */
export function chooseShowcaseTemplate(manifests: readonly Manifest[], tag: string): TemplateChoice | null {
  const wanted = tag.trim().toLowerCase();
  const eligible = manifests.filter(showcaseEligible);
  if (eligible.length === 0) return null;
  const hasTag = (m: Manifest) => wanted !== '' && m.tags.some((t) => t.toLowerCase() === wanted);
  const isShowcase = (m: Manifest) => m.tags.some((t) => t.toLowerCase() === 'showcase');
  const sorted = [...eligible].sort(
    (a, b) =>
      Number(hasTag(b)) - Number(hasTag(a)) ||
      Number(isShowcase(b)) - Number(isShowcase(a)) ||
      a.format.duration - b.format.duration ||
      a.id.localeCompare(b.id),
  );
  const best = sorted[0];
  if (!best) return null;
  const reason =
    wanted === ''
      ? `No use case was given; "${best.name}" is the shortest suitable template.`
      : hasTag(best)
        ? `"${best.name}" is tagged "${wanted}".`
        : `No template is tagged "${wanted}"; using "${best.name}" instead.`;
  return { manifest: best, reason };
}

/** Camera move for the n-th photo: a fixed cycle, so the draft is deterministic and varied. */
export function showcaseCameraMove(index: number): CameraMoveId {
  const cycle: readonly CameraMoveId[] = ['zoom-in', 'pan-right', 'zoom-out', 'pan-left'];
  return cycle[index % cycle.length] ?? CAMERA_IDS[0];
}

export type ShowcaseResult = { ok: true; project: Project; notes: string[] } | { ok: false; error: string };

/** Builds the draft project. Media items are listed with the ids the caller gave. */
export function buildShowcaseProject(manifest: Manifest, req: ShowcaseRequest): ShowcaseResult {
  const name = req.businessName.trim();
  const phone = req.phone.trim();
  if (name === '') return { ok: false, error: 'Enter the business name.' };
  if (phone === '') return { ok: false, error: 'Enter the phone number.' };
  if (!showcaseEligible(manifest)) return { ok: false, error: `"${manifest.name}" cannot make a showcase (it needs a name, a phone and a photo slot).` };
  const notes: string[] = [];
  const photos = req.photos.slice(0, MAX_SHOWCASE_PHOTOS);
  if (req.photos.length > MAX_SHOWCASE_PHOTOS) notes.push(`Only the first ${MAX_SHOWCASE_PHOTOS} photos are used.`);
  if (photos.length === 0) notes.push('No photos: the template shows its brand-colour background.');
  if (!req.logo) notes.push('No logo: the end card shows the name and phone only.');

  const project: Project = {
    version: PROJECT_VERSION,
    name: `${name} showcase`,
    templateId: manifest.id,
    media: [],
    slots: {},
    watermark: true,
  };
  const nameKey = nameSlotKey(manifest);
  const phoneKey = phoneSlotKey(manifest);
  if (nameKey) project.slots[nameKey] = { kind: 'text', value: name };
  if (phoneKey) project.slots[phoneKey] = { kind: 'text', value: phone };

  const slots = photoSlotKeys(manifest);
  if (photos.length > slots.length) notes.push(`The template has ${slots.length} photo slots; extra photos are left out.`);
  photos.slice(0, slots.length).forEach((p, i) => {
    const key = slots[i];
    if (!key) return;
    project.media.push({ id: p.id, path: `media/${p.name}`, kind: 'image', originalName: p.name });
    project.slots[key] = { kind: 'media', mediaId: p.id, camera: showcaseCameraMove(i) };
  });

  if (req.logo) {
    project.media.push({ id: req.logo.id, path: `media/${req.logo.name}`, kind: 'image', originalName: req.logo.name });
    if (manifest.slots.some((s) => s.type === 'image' && s.key === 'logo')) project.slots['logo'] = { kind: 'media', mediaId: req.logo.id };
  }
  if (req.primary && /^#[0-9a-fA-F]{6}$/.test(req.primary)) {
    project.brand = { name, primary: req.primary.toLowerCase(), font: manifest.theme.font, phone };
    if (req.logo) project.brand.logoMediaId = req.logo.id;
  }
  return { ok: true, project, notes };
}

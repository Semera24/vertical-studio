// Manifest -> form fields. Pure: the editor renders whatever this returns.

import type { Manifest, Slot } from './manifest';

interface BaseField {
  key: string;
  label: string;
  required: boolean;
  /** Short help shown under the field. */
  hint: string;
}

export type FormField =
  | (BaseField & { kind: 'media'; accept: string; acceptsVideo: boolean; acceptsImage: boolean })
  | (BaseField & { kind: 'image'; accept: string })
  | (BaseField & {
      kind: 'text';
      inputMode: 'text' | 'tel';
      multiline: boolean;
      /** Soft limit shown as a counter. Never enforced: the box measurement decides. */
      maxCharsHint: number | undefined;
      lang: Array<'am' | 'en'>;
      placeholder: string;
    });

/** "clip1" -> "Clip 1", "phoneNumber" -> "Phone number". */
export function humanizeKey(key: string): string {
  const spaced = key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function fieldFor(slot: Slot): FormField {
  const label = slot.label ?? humanizeKey(slot.key);
  switch (slot.type) {
    case 'media': {
      const video = slot.accepts.includes('video');
      const image = slot.accepts.includes('image');
      const accept = [video ? 'video/*' : '', image ? 'image/*' : ''].filter(Boolean).join(',');
      const what = video && image ? 'Video or photo' : video ? 'Video' : 'Photo';
      const hint = slot.maxDuration ? `${what}. Up to ${slot.maxDuration} s of a video is used.` : `${what}.`;
      return { kind: 'media', key: slot.key, label, required: slot.required, hint, accept, acceptsVideo: video, acceptsImage: image };
    }
    case 'image':
      return { kind: 'image', key: slot.key, label, required: slot.required, hint: 'Image (PNG with transparency works best for logos).', accept: 'image/*' };
    case 'text': {
      const lines = slot.fit.maxLines === 1 ? 'one line' : `up to ${slot.fit.maxLines} lines`;
      const hint = slot.pattern === 'phone' ? 'Phone number. Shrinks to fit, never cut.' : `Fits ${lines}; long text shrinks${slot.fit.overflow === 'truncate' ? ', then ends with …' : ''}.`;
      return {
        kind: 'text',
        key: slot.key,
        label,
        required: slot.required,
        hint,
        inputMode: slot.pattern === 'phone' ? 'tel' : 'text',
        multiline: slot.fit.maxLines > 1,
        maxCharsHint: slot.maxChars,
        lang: slot.lang,
        placeholder: slot.example ?? '',
      };
    }
  }
}

export function manifestToFormFields(manifest: Manifest): FormField[] {
  return manifest.slots.map(fieldFor);
}

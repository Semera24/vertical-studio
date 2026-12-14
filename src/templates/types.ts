// What a template scene receives. Media arrive as handles that can draw a
// frame for a given local time, so scenes stay synchronous and pure: the
// preview and the exporter make sure the needed frame is ready before drawing.

import type { DrawContext } from '../engine/context';
import type { Focus } from '../engine/fit';
import type { Rect } from '../engine/safe-zones';
import type { Scene } from '../engine/scene';
import type { CameraMoveId } from '../motion/camera';
import type { Manifest } from './manifest';

export interface MediaHandle {
  kind: 'video' | 'image';
  /** Size after rotation, i.e. as it should appear. */
  width: number;
  height: number;
  /** Video length in seconds; undefined for images. */
  durationS?: number;
  /**
   * Draws the part `src` of the frame at local time `t` (seconds from the
   * clip's start, already clamped to the clip) into `dst`.
   */
  draw(ctx: DrawContext, t: number, src: Rect, dst: Rect): void;
}

export interface TemplateInputs {
  /** Media and image slots by key. A missing key means the slot is empty. */
  media: Partial<Record<string, MediaHandle>>;
  /** Text slots by key. Missing or blank means empty. */
  text: Partial<Record<string, string>>;
  /** Focus point per media slot (where faces are). Default is the centre. */
  focus: Partial<Record<string, Focus>>;
  theme: Manifest['theme'];
  transition: Manifest['transition'];
  /** Optional Ken Burns move per photo slot (Q21). Templates that support it use it instead of their own default move. */
  camera?: Partial<Record<string, CameraMoveId>>;
}

/** When a media slot is on screen, for the editor's timeline strip. */
export interface ClipWindow {
  slotKey: string;
  startS: number;
  endS: number;
}

export interface TemplateScene extends Scene<TemplateInputs> {
  /** Optional: when each filled media slot plays. Without it the editor shows equal shares. */
  clipWindows?(inputs: TemplateInputs): ClipWindow[];
}

/** Inputs with every slot empty and the manifest's theme and transition. */
export function emptyInputs(manifest: Manifest): TemplateInputs {
  return { media: {}, text: {}, focus: {}, theme: manifest.theme, transition: manifest.transition };
}

/** Inputs filled with each text slot's example text (media stay empty). */
export function exampleInputs(manifest: Manifest): TemplateInputs {
  const inputs = emptyInputs(manifest);
  for (const slot of manifest.slots) {
    if (slot.type === 'text' && slot.example !== undefined) inputs.text[slot.key] = slot.example;
  }
  return inputs;
}

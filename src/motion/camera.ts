// Camera moves on stills (Ken Burns): pure functions of progress that give the
// source crop to draw.

import { easeInOutSine, type Easing } from '../engine/easing';
import { coverSource, CENTRE, type Focus } from '../engine/fit';
import type { Rect } from '../engine/safe-zones';

export const CAMERA_IDS = ['zoom-in', 'zoom-out', 'pan-left', 'pan-right'] as const;
export type CameraMoveId = (typeof CAMERA_IDS)[number];

export const CAMERA_MOVES: ReadonlyArray<{ id: CameraMoveId; label: string }> = [
  { id: 'zoom-in', label: 'Slow zoom in' },
  { id: 'zoom-out', label: 'Slow zoom out' },
  { id: 'pan-left', label: 'Pan left' },
  { id: 'pan-right', label: 'Pan right' },
];

export interface CameraOptions {
  /** How far the move goes: zoom 1 -> 1 + strength. Default 0.12. */
  strength?: number;
  ease?: Easing;
  focus?: Focus;
}

export interface CameraState {
  zoom: number;
  focus: Focus;
}

const clamp01 = (p: number): number => (p <= 0 ? 0 : p >= 1 ? 1 : p);

export function cameraState(id: CameraMoveId, progress: number, options: CameraOptions = {}): CameraState {
  const s = options.strength ?? 0.12;
  const e = (options.ease ?? easeInOutSine)(clamp01(progress));
  const focus = options.focus ?? CENTRE;
  switch (id) {
    case 'zoom-in':
      return { zoom: 1 + s * e, focus };
    case 'zoom-out':
      return { zoom: 1 + s * (1 - e), focus };
    // Panning needs room, so it zooms in a little and slides the focus across.
    // "Pan right" means the view moves right, so the picture appears to move left.
    case 'pan-right':
      return { zoom: 1 + s, focus: { x: 0.25 + 0.5 * e, y: focus.y } };
    case 'pan-left':
      return { zoom: 1 + s, focus: { x: 0.75 - 0.5 * e, y: focus.y } };
  }
}

/** The part of a srcW x srcH still to draw into a dstW x dstH frame at progress p. */
export function cameraSource(id: CameraMoveId, progress: number, srcW: number, srcH: number, dstW: number, dstH: number, options: CameraOptions = {}): Rect {
  const { zoom, focus } = cameraState(id, progress, options);
  return coverSource(srcW, srcH, dstW, dstH, focus, zoom);
}

export function isCameraMoveId(value: string): value is CameraMoveId {
  return (CAMERA_IDS as readonly string[]).includes(value);
}

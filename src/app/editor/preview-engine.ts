// Draws editor preview frames with the same scene code as the export (CLAUDE.md:
// preview and export use the same scene code). For each frame: a pass through
// NullContext learns which media times are needed, those frames are decoded,
// then the frame is drawn. Only the newest request is drawn; older ones are
// dropped, so scrubbing never builds a queue.

import { NullContext } from '../../engine/null-context';
import { drawWatermark } from '../../engine/watermark';
import type { DrawContext } from '../../engine/context';
import { coveredRects, safeRect, type SafeZonePresetId } from '../../engine/safe-zones';
import { newFrameCounts, openImageHandle, openVideoHandle, recordingHandle, type PreparedHandle } from '../../export/frame-sources';
import type { MediaCache } from '../../media/cache';
import type { MediaItem as LibraryItem } from '../../media/model';
import { resolveMediaSource } from '../../media/proxy-client';
import type { ProxySettings } from '../../media/proxy-spec';
import type { TemplateEntry } from '../../templates/registry';
import type { MediaHandle, TemplateInputs } from '../../templates/types';
import type { EditorState } from './store';

export interface PreviewSources {
  file(mediaId: string): File | undefined;
  item(mediaId: string): LibraryItem | undefined;
  cache: MediaCache | null;
}

interface OpenHandle {
  key: string;
  handle: PreparedHandle;
}

export class PreviewEngine {
  private readonly handles = new Map<string, OpenHandle>();
  private readonly counts = newFrameCounts();
  private busy = false;
  private next: { state: EditorState; t: number } | null = null;
  private disposed = false;
  /** How the last frame was drawn, for the status line. */
  lastNote = '';

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly template: TemplateEntry,
    private readonly sources: PreviewSources,
    private readonly scale: number,
  ) {}

  /** Asks for frame t; resolves when it (or a newer request) has been drawn. */
  request(state: EditorState, t: number): Promise<void> {
    this.next = { state, t };
    return this.pump();
  }

  private async pump(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.next && !this.disposed) {
        const { state, t } = this.next;
        this.next = null;
        await this.draw(state, t);
      }
    } finally {
      this.busy = false;
    }
  }

  private async handleFor(slotKey: string, mediaId: string, trimIn: number, trimOut: number | undefined, proxy: ProxySettings): Promise<PreparedHandle | null> {
    const file = this.sources.file(mediaId);
    const item = this.sources.item(mediaId);
    if (!file || !item || !item.decodable.ok) return null;
    const key = `${mediaId}|${trimIn}|${trimOut ?? ''}|${proxy.enabled}`;
    const open = this.handles.get(slotKey);
    if (open?.key === key) return open.handle;
    open?.handle.close();
    this.handles.delete(slotKey);
    const source = await resolveMediaSource(item, file, 'preview', proxy, this.sources.cache);
    this.lastNote = source.note ?? (source.usedProxy ? 'Previewing proxies.' : '');
    const handle = item.kind === 'video' ? await openVideoHandle(source.blob, trimIn, this.counts, trimOut) : await openImageHandle(source.blob);
    this.handles.set(slotKey, { key, handle });
    return handle;
  }

  /** Template inputs for the current state, with real handles. */
  private async inputs(state: EditorState): Promise<{ inputs: TemplateInputs; prepared: Map<string, PreparedHandle> }> {
    const media: Record<string, MediaHandle> = {};
    const prepared = new Map<string, PreparedHandle>();
    const focus: TemplateInputs['focus'] = {};
    const camera: NonNullable<TemplateInputs['camera']> = {};
    const text: TemplateInputs['text'] = {};
    const used = new Set<string>();
    for (const slot of state.manifest.slots) {
      const v = state.project.slots[slot.key];
      if (slot.type === 'text') {
        if (v?.kind === 'text' && v.value.trim() !== '') text[slot.key] = v.value;
        continue;
      }
      if (v?.kind !== 'media') continue;
      try {
        const h = await this.handleFor(slot.key, v.mediaId, v.trimStartS ?? 0, v.trimEndS, state.proxy);
        if (!h) continue;
        media[slot.key] = h;
        prepared.set(slot.key, h);
        used.add(slot.key);
        if (v.focus) focus[slot.key] = v.focus;
        if (v.camera) camera[slot.key] = v.camera;
      } catch {
        // A clip that fails to open is left out of the preview; the media bin shows why.
      }
    }
    for (const [slotKey, open] of this.handles) {
      if (!used.has(slotKey)) {
        open.handle.close();
        this.handles.delete(slotKey);
      }
    }
    const brand = state.project.brand;
    const theme = brand ? { primary: brand.primary, secondary: brand.secondary, font: brand.font } : state.manifest.theme;
    return {
      inputs: { media, text, focus, camera, theme, transition: state.project.transition ?? state.manifest.transition },
      prepared,
    };
  }

  private async draw(state: EditorState, t: number): Promise<void> {
    const { inputs, prepared } = await this.inputs(state);
    const requests = new Map<string, number>();
    const probe: Record<string, MediaHandle> = {};
    for (const [k, h] of Object.entries(inputs.media)) if (h) probe[k] = recordingHandle(h, k, requests);
    this.template.scene.render(new NullContext(), t, { ...inputs, media: probe });
    for (const [k, localT] of requests) await prepared.get(k)?.prepare(localT);
    if (this.disposed) return;
    const ctx = this.ctx;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 1080, 1920);
    this.template.scene.render(ctx, t, inputs);
    if (state.project.watermark) drawWatermark(ctx);
    drawSafeZoneOverlay(ctx, state.safeZone);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  dispose(): void {
    this.disposed = true;
    for (const open of this.handles.values()) open.handle.close();
    this.handles.clear();
  }
}

/** Shades the platform interface areas and outlines the safe box (preview only, never exported). */
export function drawSafeZoneOverlay(ctx: DrawContext, preset: SafeZonePresetId | 'off'): void {
  if (preset === 'off') return;
  ctx.save();
  ctx.fillStyle = 'rgba(255, 0, 80, 0.18)';
  for (const r of coveredRects(preset)) ctx.fillRect(r.x, r.y, r.width, r.height);
  const s = safeRect(preset);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 4;
  ctx.setLineDash([24, 16]);
  ctx.strokeRect(s.x, s.y, s.width, s.height);
  ctx.restore();
}

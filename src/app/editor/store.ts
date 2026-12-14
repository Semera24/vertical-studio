// The editor's one store: all state in one typed object, changed only by
// actions through a pure reducer (unit-tested). The project part is saved to
// project.json through the Q7 code (saveProject) by the autosave in Editor.tsx.

import type { Focus } from '../../engine/fit';
import { DEFAULT_SAFE_ZONE, type SafeZonePresetId } from '../../engine/safe-zones';
import type { ExportLog } from '../../export/job';
import type { MediaItem as LibraryItem } from '../../media/model';
import { DEFAULT_PROXY_SETTINGS, type ProxySettings } from '../../media/proxy-spec';
import type { Project } from '../../project/schema';
import { effectiveDurationS, filledMediaCount } from '../../templates/duration';
import type { Manifest } from '../../templates/manifest';
import { selectClips, type Candidate } from '../../templates/selection';
import { appendClip, clipList, moveClip, removeClip, removeMediaEverywhere, trimClip, writeClipList } from './timeline';
import type { Trim } from '../../media/trim';

export type MediaStatus = { state: 'probing' } | { state: 'ready'; item: LibraryItem } | { state: 'error'; message: string };

export type ExportStatus =
  | { state: 'idle' }
  | { state: 'running'; progress: number }
  | { state: 'done'; log: ExportLog; url: string; bytes: number }
  | { state: 'failed'; message: string }
  | { state: 'canceled' };

export type SaveStatus = { state: 'saved'; at: string } | { state: 'unsaved' } | { state: 'saving' } | { state: 'error'; message: string } | { state: 'off'; message: string };

export interface EditorState {
  project: Project;
  manifest: Manifest;
  /** Probe status per media id (files themselves live outside the state). */
  media: Record<string, MediaStatus>;
  playheadS: number;
  playing: boolean;
  safeZone: SafeZonePresetId | 'off';
  proxy: ProxySettings;
  selectedClip: number | null;
  exportStatus: ExportStatus;
  saveStatus: SaveStatus;
  /** Bumps on every project change, so autosave knows something changed. */
  revision: number;
  /** Last message for the operator (an edit that was refused, for example). */
  notice: string | null;
}

export type EditorAction =
  | { type: 'project/loaded'; project: Project }
  | { type: 'media/added'; id: string; path: string; kind: 'video' | 'image' | 'audio'; name: string }
  | { type: 'media/probed'; id: string; item: LibraryItem }
  | { type: 'media/failed'; id: string; message: string }
  | { type: 'media/removed'; id: string }
  | { type: 'clip/append'; mediaId: string }
  | { type: 'clip/move'; from: number; to: number }
  | { type: 'clip/remove'; index: number }
  | { type: 'clip/trim'; index: number; trim: Trim; edited: 'in' | 'out' }
  | { type: 'clip/select'; index: number | null }
  /** Fills the clip strip from the media bin with the rule in src/templates/selection.ts. */
  | { type: 'clip/autofill' }
  | { type: 'slot/text'; key: string; value: string }
  | { type: 'slot/image'; key: string; mediaId: string | null }
  | { type: 'slot/focus'; key: string; focus: Focus }
  | { type: 'project/watermark'; on: boolean }
  | { type: 'playhead/set'; t: number }
  | { type: 'playhead/step'; frames: number }
  | { type: 'play/toggle' }
  | { type: 'play/set'; playing: boolean }
  | { type: 'safeZone/set'; value: SafeZonePresetId | 'off' }
  | { type: 'proxy/set'; enabled: boolean }
  | { type: 'export/status'; status: ExportStatus }
  | { type: 'save/status'; status: SaveStatus }
  | { type: 'notice/clear' };

export function initialState(project: Project, manifest: Manifest): EditorState {
  return {
    project,
    manifest,
    media: {},
    playheadS: 0,
    playing: false,
    safeZone: DEFAULT_SAFE_ZONE,
    proxy: DEFAULT_PROXY_SETTINGS,
    selectedClip: null,
    exportStatus: { state: 'idle' },
    saveStatus: { state: 'unsaved' },
    revision: 0,
    notice: null,
  };
}

export function durationS(state: EditorState): number {
  return effectiveDurationS(state.manifest, filledMediaCount(state.manifest, (k) => state.project.slots[k]?.kind === 'media'));
}

/** Last frame start: the playhead never goes past it. */
export function lastFrameTime(state: EditorState): number {
  const fps = state.manifest.format.fps;
  return Math.max(0, Math.round(durationS(state) * fps) - 1) / fps;
}

function clampPlayhead(state: EditorState, t: number): number {
  if (!Number.isFinite(t)) return 0;
  const fps = state.manifest.format.fps;
  const snapped = Math.round(t * fps) / fps;
  return Math.min(lastFrameTime(state), Math.max(0, snapped));
}

function withProject(state: EditorState, project: Project): EditorState {
  return { ...state, project, revision: state.revision + 1, saveStatus: state.saveStatus.state === 'off' ? state.saveStatus : { state: 'unsaved' }, notice: null };
}

function durationOf(state: EditorState, mediaId: string): number | null {
  const s = state.media[mediaId];
  if (s?.state === 'ready' && s.item.info && s.item.info.kind !== 'image') return s.item.info.durationS;
  const saved = state.project.media.find((m) => m.id === mediaId)?.durationS;
  return saved ?? null;
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'project/loaded':
      return { ...state, project: action.project, revision: state.revision + 1, saveStatus: { state: 'saved', at: action.project.updatedAt ?? '' } };
    case 'media/added': {
      if (state.project.media.some((m) => m.id === action.id)) return state;
      const project: Project = { ...state.project, media: [...state.project.media, { id: action.id, path: action.path, kind: action.kind, originalName: action.name }] };
      return { ...withProject(state, project), media: { ...state.media, [action.id]: { state: 'probing' } } };
    }
    case 'media/probed': {
      const info = action.item.info;
      const media = state.project.media.map((m) => {
        if (m.id !== action.id) return m;
        const next = { ...m, kind: action.item.kind };
        if (info && info.kind !== 'image' && info.durationS > 0) next.durationS = info.durationS;
        if (info && info.kind !== 'audio') {
          next.width = info.displayWidth;
          next.height = info.displayHeight;
        }
        return next;
      });
      const status: MediaStatus = action.item.decodable.ok ? { state: 'ready', item: action.item } : { state: 'error', message: action.item.decodable.message };
      return { ...withProject(state, { ...state.project, media }), media: { ...state.media, [action.id]: status } };
    }
    case 'media/failed':
      return { ...state, media: { ...state.media, [action.id]: { state: 'error', message: action.message } } };
    case 'media/removed': {
      const rest = { ...state.media };
      delete rest[action.id];
      return { ...withProject(state, removeMediaEverywhere(state.project, state.manifest, action.id)), media: rest, selectedClip: null };
    }
    case 'clip/append': {
      const status = state.media[action.mediaId];
      if (status?.state === 'error') return { ...state, notice: status.message };
      const kind = state.project.media.find((m) => m.id === action.mediaId)?.kind;
      if (kind === 'audio') return { ...state, notice: 'Sound files go in the music and voice settings, not on the clip strip.' };
      const r = appendClip(state.project, state.manifest, action.mediaId);
      if (!r.ok) return { ...state, notice: r.error };
      return { ...withProject(state, r.project), selectedClip: clipList(r.project, state.manifest).length - 1 };
    }
    case 'clip/move': {
      const r = moveClip(state.project, state.manifest, action.from, action.to);
      if (!r.ok) return { ...state, notice: r.error };
      const count = clipList(r.project, state.manifest).length;
      return { ...withProject(state, r.project), selectedClip: Math.max(0, Math.min(count - 1, action.to)) };
    }
    case 'clip/remove': {
      const r = removeClip(state.project, state.manifest, action.index);
      if (!r.ok) return { ...state, notice: r.error };
      return { ...withProject(state, r.project), selectedClip: null };
    }
    case 'clip/trim': {
      const clip = clipList(state.project, state.manifest)[action.index];
      if (!clip) return { ...state, notice: 'There is no clip there.' };
      const d = durationOf(state, clip.mediaId);
      if (d === null) return { ...state, notice: 'Wait until the clip has been read before trimming it.' };
      const r = trimClip(state.project, state.manifest, action.index, action.trim, d, action.edited);
      return r.ok ? withProject(state, r.project) : { ...state, notice: r.error };
    }
    case 'clip/select':
      return { ...state, selectedClip: action.index };
    case 'clip/autofill': {
      const candidates: Candidate[] = state.project.media.map((m) => {
        const s = state.media[m.id];
        const item = s?.state === 'ready' ? s.item : null;
        const d = item?.info && item.info.kind !== 'image' ? item.info.durationS : (m.durationS ?? null);
        return { mediaId: m.id, kind: m.kind, durationS: d, usable: item !== null };
      });
      // Image slots such as the logo are not clips: leave their media out.
      const imageSlotIds = new Set(state.manifest.slots.flatMap((sl) => (sl.type === 'image' ? [state.project.slots[sl.key]] : [])).flatMap((v) => (v?.kind === 'media' ? [v.mediaId] : [])));
      const sel = selectClips(state.manifest, candidates.filter((c) => !imageSlotIds.has(c.mediaId)));
      if (sel.picks.length === 0) return { ...state, notice: 'There is nothing in the media bin that can go on the strip yet.' };
      const r = writeClipList(
        state.project,
        state.manifest,
        sel.picks.map((p) => ({ kind: 'media' as const, mediaId: p.mediaId, ...(p.trimStartS !== undefined ? { trimStartS: p.trimStartS } : {}), ...(p.trimEndS !== undefined ? { trimEndS: p.trimEndS } : {}) })),
      );
      if (!r.ok) return { ...state, notice: r.error };
      const left = sel.skipped.length > 0 ? ` Left out ${sel.skipped.length}: ${[...new Set(sel.skipped.map((s) => s.reason))].join('; ')}.` : '';
      return { ...withProject(state, r.project), selectedClip: null, notice: `Filled ${sel.picks.length} clip slots from the bin.${left}` };
    }
    case 'slot/text': {
      const slots: Project['slots'] = { ...state.project.slots };
      if (action.value === '') delete slots[action.key];
      else slots[action.key] = { kind: 'text', value: action.value };
      return withProject(state, { ...state.project, slots });
    }
    case 'slot/image': {
      const slots: Project['slots'] = { ...state.project.slots };
      if (action.mediaId === null) delete slots[action.key];
      else slots[action.key] = { kind: 'media', mediaId: action.mediaId };
      return withProject(state, { ...state.project, slots });
    }
    case 'slot/focus': {
      const v = state.project.slots[action.key];
      if (v?.kind !== 'media') return state;
      const focus = { x: Math.min(1, Math.max(0, action.focus.x)), y: Math.min(1, Math.max(0, action.focus.y)) };
      return withProject(state, { ...state.project, slots: { ...state.project.slots, [action.key]: { ...v, focus } } });
    }
    case 'project/watermark': {
      const project: Project = { ...state.project };
      if (action.on) project.watermark = true;
      else delete project.watermark;
      return withProject(state, project);
    }
    case 'playhead/set':
      return { ...state, playheadS: clampPlayhead(state, action.t) };
    case 'playhead/step':
      return { ...state, playing: false, playheadS: clampPlayhead(state, state.playheadS + action.frames / state.manifest.format.fps) };
    case 'play/toggle':
      if (!state.playing && state.playheadS >= lastFrameTime(state)) return { ...state, playing: true, playheadS: 0 };
      return { ...state, playing: !state.playing };
    case 'play/set':
      return { ...state, playing: action.playing };
    case 'safeZone/set':
      return { ...state, safeZone: action.value };
    case 'proxy/set':
      return { ...state, proxy: { enabled: action.enabled } };
    case 'export/status':
      return { ...state, exportStatus: action.status };
    case 'save/status':
      return { ...state, saveStatus: action.status };
    case 'notice/clear':
      return { ...state, notice: null };
  }
}

/**
 * Reasons the Export button is disabled, in plain words. Empty = ready.
 * `exportSupported` comes from the startup checks (Q19); null = not known yet.
 */
export function exportBlockers(state: EditorState, exportSupported: boolean | null = true): string[] {
  const out: string[] = [];
  if (state.exportStatus.state === 'running') out.push('An export is already running.');
  if (exportSupported === false) out.push('This browser cannot export video (see the startup checks).');
  for (const slot of state.manifest.slots) {
    if (!slot.required) continue;
    const v = state.project.slots[slot.key];
    const empty = !v || (v.kind === 'text' && v.value.trim() === '');
    if (empty) out.push(`"${slot.label ?? slot.key}" is required and still empty.`);
  }
  const used = new Set<string>();
  for (const v of Object.values(state.project.slots)) if (v.kind === 'media') used.add(v.mediaId);
  for (const id of used) {
    const s = state.media[id];
    const name = state.project.media.find((m) => m.id === id)?.originalName ?? id;
    if (!s) out.push(`"${name}" is not loaded in this session; add the file again.`);
    else if (s.state === 'probing') out.push(`"${name}" is still being read.`);
    else if (s.state === 'error') out.push(`"${name}" cannot be used: ${s.message}`);
  }
  return out;
}

/** A tiny observable store around the reducer (used with React's useSyncExternalStore). */
export interface Store {
  getState(): EditorState;
  dispatch(action: EditorAction): void;
  subscribe(listener: () => void): () => void;
}

export function createStore(initial: EditorState): Store {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch(action) {
      const next = editorReducer(state, action);
      if (next === state) return;
      state = next;
      for (const l of listeners) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

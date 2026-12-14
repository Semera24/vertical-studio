// Things the editor needs that are not plain state: the original files, the
// media cache, the project folder, the export queue. The store holds only
// serialisable state; this object does the async work and dispatches results.

import { ExportFailure, runExport, type ExportResult } from '../../export/exporter';
import type { AudioPayload, ExportSpec } from '../../export/job';
import { decodeAudio, renderMix, silentAudio } from '../../export/mix-render';
import { buildExportSpec } from '../../export/project-inputs';
import { ExportQueue } from '../../export/queue';
import { openOpfsCache, type MediaCache } from '../../media/cache';
import { mediaKindOf, type MediaItem as LibraryItem } from '../../media/model';
import { createMediaItem } from '../../media/probe';
import { loadProject, saveProject } from '../../project/save-load';
import { FolderStorage, type ProjectStorage } from '../../project/storage';
import type { Project } from '../../project/schema';
import type { Store } from './store';

/** File names in a project folder: keep letters, digits, dots and dashes. */
export function safeFileName(name: string): string {
  const cleaned = name.normalize('NFC').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 80) : 'file';
}

interface ExportJob {
  spec: ExportSpec;
  audio: AudioPayload;
  mixMs: number;
}

let idCounter = 0;

export class EditorServices {
  readonly files = new Map<string, File>();
  readonly items = new Map<string, LibraryItem>();
  cache: MediaCache | null = null;
  storage: ProjectStorage | null = null;
  storageLabel = '';
  private readonly queue = new ExportQueue<ExportJob, ExportResult>((job, signal, onProgress) =>
    runExport(job.spec, job.audio, { signal, onProgress, mixMs: job.mixMs }),
  );
  private currentExport: number | null = null;

  constructor(private readonly store: Store) {}

  /** Opens the media cache and the project folder (OPFS "projects/current" by default). */
  async init(): Promise<void> {
    try {
      this.cache = await openOpfsCache();
    } catch {
      this.cache = null;
    }
    try {
      if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) throw new Error('no OPFS');
      const root = await navigator.storage.getDirectory();
      const projects = await root.getDirectoryHandle('projects', { create: true });
      this.useFolder(await projects.getDirectoryHandle('current', { create: true }), 'browser storage (projects/current)');
    } catch {
      this.store.dispatch({ type: 'save/status', status: { state: 'off', message: 'This browser has no private storage; the project cannot be saved.' } });
    }
  }

  useFolder(handle: FileSystemDirectoryHandle, label: string): void {
    this.storage = new FolderStorage(handle);
    this.storageLabel = label;
  }

  /** Template id of the saved project.json, or null when there is none or it cannot be read. */
  async savedTemplateId(): Promise<string | null> {
    if (!this.storage || !(await this.storage.exists('project.json'))) return null;
    const r = await loadProject(this.storage);
    return r.ok ? r.project.templateId : null;
  }

  /** Loads project.json from the folder, if there is one. */
  async loadSaved(): Promise<boolean> {
    if (!this.storage || !(await this.storage.exists('project.json'))) return false;
    const r = await loadProject(this.storage);
    if (!r.ok) {
      this.store.dispatch({ type: 'save/status', status: { state: 'error', message: `The saved project could not be opened: ${r.error}` } });
      return false;
    }
    if (r.project.templateId !== this.store.getState().manifest.id) return false;
    this.store.dispatch({ type: 'project/loaded', project: r.project });
    return true;
  }

  async save(): Promise<void> {
    if (!this.storage) return;
    const { project, revision } = this.store.getState();
    this.store.dispatch({ type: 'save/status', status: { state: 'saving' } });
    try {
      const saved: Project = await saveProject(this.storage, project, new Date());
      // Only mark saved if nothing changed while writing.
      if (this.store.getState().revision === revision) {
        this.store.dispatch({ type: 'save/status', status: { state: 'saved', at: saved.updatedAt ?? '' } });
      } else {
        this.store.dispatch({ type: 'save/status', status: { state: 'unsaved' } });
      }
    } catch (e) {
      this.store.dispatch({ type: 'save/status', status: { state: 'error', message: e instanceof Error ? e.message : String(e) } });
    }
  }

  // DECISION (question 16): files stay in memory for this session; they are not
  // copied into the project folder yet, so a reload asks for them again.
  /** Adds files to the media bin and probes them. A file the project already lists (same name) is matched to it. */
  async importFiles(list: Iterable<File>): Promise<void> {
    const jobs: Array<Promise<void>> = [];
    for (const file of list) {
      const kind = mediaKindOf(file.name, file.type);
      const known = this.store.getState().project.media.find((m) => m.originalName === file.name && !this.files.has(m.id));
      const id = known?.id ?? `m${Date.now().toString(36)}${(idCounter++).toString(36)}`;
      this.files.set(id, file);
      if (!known) this.store.dispatch({ type: 'media/added', id, path: `media/${safeFileName(file.name)}`, kind: kind ?? 'video', name: file.name });
      jobs.push(this.probe(id, file));
    }
    await Promise.all(jobs);
  }

  /** Attaches files to media items the project already lists (by id), and probes them. */
  async attachFiles(pairs: ReadonlyArray<{ id: string; file: File }>): Promise<void> {
    await Promise.all(
      pairs.map(({ id, file }) => {
        this.files.set(id, file);
        return this.probe(id, file);
      }),
    );
  }

  private async probe(id: string, file: File): Promise<void> {
    try {
      const item = await createMediaItem(file, id, this.cache);
      this.items.set(id, item);
      this.store.dispatch({ type: 'media/probed', id, item });
    } catch (e) {
      this.store.dispatch({ type: 'media/failed', id, message: e instanceof Error ? e.message : String(e) });
    }
  }

  remove(id: string): void {
    this.files.delete(id);
    this.items.delete(id);
    this.store.dispatch({ type: 'media/removed', id });
  }

  private async audioFor(project: Project, durationS: number): Promise<{ audio: AudioPayload; mixMs: number }> {
    const t0 = performance.now();
    const plan = project.mix;
    if (!plan) return { audio: silentAudio(durationS), mixMs: performance.now() - t0 };
    const sources = new Map<string, AudioBuffer>();
    for (const track of plan.tracks) {
      let file: Blob | undefined;
      if (track.source.kind === 'clip') {
        const v = project.slots[track.source.slotKey];
        if (v?.kind === 'media') file = this.files.get(v.mediaId);
      } else {
        const path = track.source.path;
        const m = project.media.find((x) => x.path === path);
        if (m) file = this.files.get(m.id);
      }
      const buffer = file ? await decodeAudio(file) : null;
      if (buffer) sources.set(track.id, buffer);
    }
    const mix = await renderMix({ ...plan, durationS }, sources);
    return { audio: mix, mixMs: performance.now() - t0 };
  }

  async exportVideo(): Promise<void> {
    const state = this.store.getState();
    const spec = buildExportSpec(state.project, state.manifest, (id) => this.files.get(id));
    if (!spec.ok) {
      this.store.dispatch({ type: 'export/status', status: { state: 'failed', message: spec.error } });
      return;
    }
    this.store.dispatch({ type: 'export/status', status: { state: 'running', progress: 0 } });
    try {
      const { audio, mixMs } = await this.audioFor(state.project, spec.spec.durationS);
      const id = this.queue.add({ spec: spec.spec, audio, mixMs });
      this.currentExport = id;
      const off = this.queue.subscribe((entries) => {
        const e = entries.find((x) => x.id === id);
        if (e?.state === 'running') this.store.dispatch({ type: 'export/status', status: { state: 'running', progress: e.progress } });
      });
      const done = await this.queue.whenFinished(id);
      off();
      this.currentExport = null;
      if (done.state === 'done' && done.result) {
        const url = URL.createObjectURL(done.result.blob);
        this.store.dispatch({ type: 'export/status', status: { state: 'done', log: done.result.log, url, bytes: done.result.blob.size } });
      } else if (done.state === 'canceled') {
        this.store.dispatch({ type: 'export/status', status: { state: 'canceled' } });
      } else {
        this.store.dispatch({ type: 'export/status', status: { state: 'failed', message: done.error ?? 'The export failed.' } });
      }
    } catch (e) {
      const message = e instanceof ExportFailure || e instanceof Error ? e.message : String(e);
      this.store.dispatch({ type: 'export/status', status: { state: 'failed', message } });
    }
  }

  cancelExport(): void {
    if (this.currentExport !== null) this.queue.cancel(this.currentExport);
  }
}

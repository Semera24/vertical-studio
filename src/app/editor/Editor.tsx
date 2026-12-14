// The editor screen (task B3): media bin (left), 9:16 preview (centre), slot
// panel (right), clip strip (bottom). Requirements, "What the app looks like".
// All state is in one store (store.ts); this file only draws it and sends actions.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent, type ReactNode } from 'react';
import { SAFE_ZONE_IDS, SAFE_ZONE_PRESETS, type SafeZonePresetId } from '../../engine/safe-zones';
import { formatExportLog } from '../../export/job';
import { generateProxy } from '../../media/proxy-client';
import { chooseSource } from '../../media/proxy-spec';
import { humanizeKey, manifestToFormFields, type FormField } from '../../templates/form';
import type { TemplateEntry } from '../../templates/registry';
import type { MediaHandle, TemplateInputs } from '../../templates/types';
import { PreviewEngine } from './preview-engine';
import type { EditorServices } from './services';
import { durationS, exportBlockers, lastFrameTime, type EditorState, type Store } from './store';
import { clipList, clipTrim, stripEntries } from './timeline';
import { makeClip, makeImage } from '../generated-media';
import './editor.css';

function useEditor(store: Store): EditorState {
  return useSyncExternalStore(store.subscribe, store.getState);
}

function formatTime(t: number): string {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable);
}

export interface EditorProps {
  store: Store;
  services: EditorServices;
  template: TemplateEntry;
  /** From the startup checks (Q19); null while unknown. */
  exportSupported: boolean | null;
  /** Show the "add generated test media" button (URL has ?test). */
  testTools?: boolean;
  header?: ReactNode;
}

export function Editor({ store, services, template, exportSupported, testTools, header }: EditorProps) {
  const state = useEditor(store);

  // Keyboard: Space plays or pauses; left and right arrows step one frame.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code === 'Space') {
        e.preventDefault();
        store.dispatch({ type: 'play/toggle' });
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        store.dispatch({ type: 'playhead/step', frames: e.key === 'ArrowLeft' ? -1 : 1 });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  // Autosave: 800 ms after the last project change.
  useEffect(() => {
    if (state.saveStatus.state !== 'unsaved') return;
    const timer = setTimeout(() => void services.save(), 800);
    return () => clearTimeout(timer);
  }, [state.revision, state.saveStatus.state, services]);

  return (
    <div className="editor">
      <header className="editor-top">
        <strong>{state.project.name}</strong>
        <span className="muted"> · {state.manifest.name}</span>
        {header}
        <SaveBadge state={state} label={services.storageLabel} />
      </header>
      <MediaBin state={state} store={store} services={services} testTools={testTools} />
      <Preview state={state} store={store} services={services} template={template} />
      <SlotPanel state={state} store={store} services={services} exportSupported={exportSupported} />
      <Strip state={state} store={store} template={template} />
      {state.notice && (
        <div className="notice" role="status">
          {state.notice} <button onClick={() => store.dispatch({ type: 'notice/clear' })}>OK</button>
        </div>
      )}
    </div>
  );
}

function SaveBadge({ state, label }: { state: EditorState; label: string }) {
  const s = state.saveStatus;
  const text =
    s.state === 'saved' ? `Saved${label ? ` to ${label}` : ''}` : s.state === 'saving' ? 'Saving…' : s.state === 'unsaved' ? 'Unsaved changes' : s.state === 'off' ? s.message : `Not saved: ${s.message}`;
  return <span className={`save save-${s.state}`}>{text}</span>;
}

// ---- Media bin ---------------------------------------------------------------

function MediaBin({ state, store, services, testTools }: { state: EditorState; store: Store; services: EditorServices; testTools?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files.length > 0) void services.importFiles(Array.from(e.dataTransfer.files));
  };
  const addTestMedia = async () => {
    const files = [
      await makeClip({ name: 'test-clip-1.mp4', width: 640, height: 360, seconds: 4, rotation: 90, colour: '#2e86de', codec: 'avc' }),
      await makeClip({ name: 'test-clip-2.mp4', width: 640, height: 360, seconds: 4, rotation: 0, colour: '#10ac84', codec: 'avc' }),
      await makeImage('test-photo.png', 900, 1200, '#ee5253', 'PHOTO'),
      await makeImage('test-logo.png', 400, 400, '#222f3e', 'LOGO'),
    ];
    await services.importFiles(files);
  };
  return (
    <aside className="panel bin" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
      <h2>Media</h2>
      <div className="tiles">
        {state.project.media.map((m) => {
          const status = state.media[m.id];
          const item = status?.state === 'ready' ? status.item : undefined;
          const inUse = Object.values(state.project.slots).some((v) => v.kind === 'media' && v.mediaId === m.id);
          return (
            <div key={m.id} className={`tile ${status?.state ?? 'missing'}`} title={m.originalName}>
              <div className="tile-name">{m.originalName ?? m.path}</div>
              <div className="tile-info">
                {!status && 'Not loaded: add the file again'}
                {status?.state === 'probing' && 'Reading…'}
                {status?.state === 'error' && <span className="bad">{status.message}</span>}
                {item?.info && item.info.kind !== 'audio' && `${item.info.displayWidth}×${item.info.displayHeight}`}
                {item?.info && item.info.kind !== 'image' && ` · ${item.info.durationS.toFixed(1)} s`}
              </div>
              {item?.warnings.map((w) => (
                <div key={w.code} className="warn" title={w.message}>⚠ {w.message}</div>
              ))}
              <div className="tile-actions">
                {m.kind !== 'audio' && status?.state === 'ready' && (
                  <button onClick={() => store.dispatch({ type: 'clip/append', mediaId: m.id })}>Add to strip</button>
                )}
                <button onClick={() => services.remove(m.id)} title={inUse ? 'Also removes it from the video' : 'Remove'}>Remove</button>
              </div>
            </div>
          );
        })}
      </div>
      <button className={`import ${over ? 'over' : ''}`} onClick={() => input.current?.click()}>
        + Import clips and photos
        <span className="muted">Drag files in, or click to choose</span>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept="video/*,image/*,audio/*"
        onChange={(e) => {
          const files = e.target.files;
          if (files) void services.importFiles(Array.from(files));
          e.target.value = '';
        }}
      />
      {testTools && (
        <button className="small" onClick={() => void addTestMedia()}>
          Add generated test media
        </button>
      )}
    </aside>
  );
}

// ---- Preview -----------------------------------------------------------------

const PREVIEW_SCALE = 0.5;

function Preview({ state, store, services, template }: { state: EditorState; store: Store; services: EditorServices; template: TemplateEntry }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<PreviewEngine | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const e = new PreviewEngine(ctx, template, { file: (id) => services.files.get(id), item: (id) => services.items.get(id), cache: services.cache }, PREVIEW_SCALE);
    engine.current = e;
    return () => {
      e.dispose();
      engine.current = null;
    };
  }, [template, services]);

  // Redraw whenever the frame or anything it shows changes.
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    void e.request(state, state.playheadS).then(() => setNote(e.lastNote));
  }, [state.playheadS, state.project, state.media, state.safeZone, state.proxy, state]);

  // Playback: advance the playhead with the clock; frames that are not ready in time are skipped.
  useEffect(() => {
    if (!state.playing) return;
    const startT = store.getState().playheadS;
    const startClock = performance.now();
    let raf = 0;
    const tick = () => {
      const t = startT + (performance.now() - startClock) / 1000;
      const end = lastFrameTime(store.getState());
      if (t >= end) {
        store.dispatch({ type: 'playhead/set', t: end });
        store.dispatch({ type: 'play/set', playing: false });
        return;
      }
      store.dispatch({ type: 'playhead/set', t });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state.playing, store]);

  const total = durationS(state);
  return (
    <main className="panel preview">
      <div className="phone">
        <canvas ref={canvas} width={1080 * PREVIEW_SCALE} height={1920 * PREVIEW_SCALE} aria-label="Video preview" />
      </div>
      <div className="transport">
        <button onClick={() => store.dispatch({ type: 'play/toggle' })} aria-label={state.playing ? 'Pause' : 'Play'}>
          {state.playing ? '❚❚ Pause' : '▶ Play'}
        </button>
        <input
          type="range"
          aria-label="Scrub"
          min={0}
          max={lastFrameTime(state)}
          step={1 / state.manifest.format.fps}
          value={state.playheadS}
          onChange={(e) => {
            store.dispatch({ type: 'play/set', playing: false });
            store.dispatch({ type: 'playhead/set', t: Number(e.target.value) });
          }}
        />
        <span className="time">
          {formatTime(state.playheadS)} / {formatTime(total)}
        </span>
      </div>
      <div className="transport">
        <label>
          Safe zone{' '}
          <select value={state.safeZone} onChange={(e) => store.dispatch({ type: 'safeZone/set', value: e.target.value === 'off' ? 'off' : toPreset(e.target.value) })}>
            {SAFE_ZONE_IDS.map((id) => (
              <option key={id} value={id}>
                {SAFE_ZONE_PRESETS[id].label}
              </option>
            ))}
            <option value="off">Off</option>
          </select>
        </label>
        <span className="muted">Space: play/pause · ← →: one frame</span>
      </div>
      {note && <div className="muted">{note}</div>}
    </main>
  );
}

function toPreset(value: string): SafeZonePresetId {
  return SAFE_ZONE_IDS.find((id) => id === value) ?? 'universal';
}

// ---- Slot panel ----------------------------------------------------------------

function SlotPanel({ state, store, services, exportSupported }: { state: EditorState; store: Store; services: EditorServices; exportSupported: boolean | null }) {
  const fields = useMemo(() => manifestToFormFields(state.manifest), [state.manifest]);
  const blockers = exportBlockers(state, exportSupported);
  const exp = state.exportStatus;
  return (
    <aside className="panel slots">
      <h2>Template slots</h2>
      {fields.map((f) => (
        <SlotField key={f.key} field={f} state={state} store={store} />
      ))}
      <FocusControl state={state} store={store} />
      <div className="field">
        <label>
          <input type="checkbox" checked={state.project.watermark === true} onChange={(e) => store.dispatch({ type: 'project/watermark', on: e.target.checked })} /> &quot;Sample&quot; watermark
        </label>
        <div className="hint">For unpaid showcase videos. Turn it off for the paid version.</div>
      </div>
      <ProxySetting state={state} store={store} services={services} />
      <div className="export">
        <button className="export-button" disabled={blockers.length > 0} onClick={() => void services.exportVideo()}>
          Export MP4
        </button>
        {blockers.length > 0 && (
          <ul className="blockers" aria-label="Why Export is disabled">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        )}
        {exp.state === 'running' && (
          <div>
            <progress max={1} value={exp.progress} /> {Math.round(exp.progress * 100)} %{' '}
            <button onClick={() => services.cancelExport()}>Cancel</button>
          </div>
        )}
        {exp.state === 'done' && (
          <div>
            <a href={exp.url} download={`${state.project.name}.mp4`}>
              Download MP4 ({(exp.bytes / 1e6).toFixed(1)} MB)
            </a>
            <details>
              <summary>Export log</summary>
              <pre>{formatExportLog(exp.log)}</pre>
            </details>
          </div>
        )}
        {exp.state === 'failed' && <div className="bad">Export failed: {exp.message}</div>}
        {exp.state === 'canceled' && <div className="muted">Export canceled.</div>}
      </div>
    </aside>
  );
}

function SlotField({ field, state, store }: { field: FormField; state: EditorState; store: Store }) {
  const value = state.project.slots[field.key];
  if (field.kind === 'text') {
    const text = value?.kind === 'text' ? value.value : '';
    const props = {
      id: `slot-${field.key}`,
      value: text,
      placeholder: field.placeholder,
      dir: 'auto' as const,
      lang: field.lang[0],
      inputMode: field.inputMode,
      onChange: (e: { target: { value: string } }) => store.dispatch({ type: 'slot/text', key: field.key, value: e.target.value }),
    };
    return (
      <div className="field">
        <label htmlFor={props.id}>
          {field.label}
          {field.required && ' *'}
        </label>
        {field.multiline ? <textarea rows={2} {...props} /> : <input type="text" {...props} />}
        <div className="hint">
          {field.hint}
          {field.maxCharsHint !== undefined && ` ${text.length}/${field.maxCharsHint}`}
        </div>
      </div>
    );
  }
  if (field.kind === 'image') {
    const images = state.project.media.filter((m) => m.kind === 'image');
    const current = value?.kind === 'media' ? value.mediaId : '';
    return (
      <div className="field">
        <label htmlFor={`slot-${field.key}`}>
          {field.label}
          {field.required && ' *'}
        </label>
        <select id={`slot-${field.key}`} value={current} onChange={(e) => store.dispatch({ type: 'slot/image', key: field.key, mediaId: e.target.value || null })}>
          <option value="">(none)</option>
          {images.map((m) => (
            <option key={m.id} value={m.id}>
              {m.originalName ?? m.path}
            </option>
          ))}
        </select>
        <div className="hint">{field.hint}</div>
      </div>
    );
  }
  const name = value?.kind === 'media' ? (state.project.media.find((m) => m.id === value.mediaId)?.originalName ?? value.mediaId) : null;
  return (
    <div className="field compact">
      <span>{field.label}</span> <span className="muted">{name ?? 'empty (fill it from the strip)'}</span>
    </div>
  );
}

function FocusControl({ state, store }: { state: EditorState; store: Store }) {
  const index = state.selectedClip;
  if (index === null) return null;
  const clip = clipList(state.project, state.manifest)[index];
  const slot = state.manifest.slots.filter((s) => s.type === 'media')[index];
  if (!clip || !slot) return null;
  const focus = clip.focus ?? { x: 0.5, y: 0.5 };
  const set = (x: number, y: number) => store.dispatch({ type: 'slot/focus', key: slot.key, focus: { x, y } });
  return (
    <div className="field">
      <label>Focus point (clip {index + 1})</label>
      <div className="focus-row">
        <span>←→</span>
        <input type="range" min={0} max={1} step={0.01} value={focus.x} aria-label="Focus left to right" onChange={(e) => set(Number(e.target.value), focus.y)} />
      </div>
      <div className="focus-row">
        <span>↑↓</span>
        <input type="range" min={0} max={1} step={0.01} value={focus.y} aria-label="Focus top to bottom" onChange={(e) => set(focus.x, Number(e.target.value))} />
      </div>
      <div className="hint">Moves the crop so the important part stays in the frame.</div>
    </div>
  );
}

function ProxySetting({ state, store, services }: { state: EditorState; store: Store; services: EditorServices }) {
  const [busy, setBusy] = useState('');
  const make = useCallback(async () => {
    if (!services.cache) return;
    const cache = services.cache;
    for (const [id, item] of services.items) {
      const file = services.files.get(id);
      if (!file || chooseSource(item, 'preview', { enabled: true }).use !== 'proxy') continue;
      setBusy(`Making proxy for ${item.name}…`);
      await generateProxy(item, file, cache, { onProgress: (p) => setBusy(`Making proxy for ${item.name}: ${Math.round(p * 100)} %`) });
    }
    setBusy('');
    store.dispatch({ type: 'proxy/set', enabled: true });
  }, [services, store]);
  return (
    <div className="field">
      <label>
        <input type="checkbox" checked={state.proxy.enabled} onChange={(e) => (e.target.checked ? void make() : store.dispatch({ type: 'proxy/set', enabled: false }))} /> Use proxies for
        clips above 1080p
      </label>
      <div className="hint">{busy || 'Smoother scrubbing of 4K clips. Export always uses the originals.'}</div>
    </div>
  );
}

// ---- Clip strip --------------------------------------------------------------------

function Strip({ state, store, template }: { state: EditorState; store: Store; template: TemplateEntry }) {
  const total = durationS(state);
  const windows = useMemo(() => {
    if (!template.scene.clipWindows) return null;
    const stub = (w: number, h: number): MediaHandle => ({ kind: 'image', width: w, height: h, draw: () => undefined });
    const media: TemplateInputs['media'] = {};
    for (const s of state.manifest.slots) if (state.project.slots[s.key]?.kind === 'media') media[s.key] = stub(1080, 1920);
    return template.scene.clipWindows({ media, text: {}, focus: {}, theme: state.manifest.theme, transition: state.project.transition ?? state.manifest.transition });
  }, [template, state.project, state.manifest]);
  const entries = stripEntries(state.project, state.manifest, windows);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  let filledIndex = -1;
  return (
    <section className="panel strip" aria-label="Clip strip">
      <div className="strip-head">
        <h2>Clips fill the template slots in order</h2>
        <span className="muted">Drag to reorder · click a clip to trim and set its focus</span>
        <button className="small" onClick={() => store.dispatch({ type: 'clip/autofill' })} title="Uses every usable clip in the bin, in order; skips clips under 1 s; spreads the choice when there are more clips than slots">
          Auto-fill from the bin
        </button>
      </div>
      <div
        className="strip-track"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (e.target === e.currentTarget) store.dispatch({ type: 'playhead/set', t: ((e.clientX - rect.left) / rect.width) * total });
        }}
      >
        {entries.map((entry) => {
          if (!entry.clip || !entry.window) {
            return (
              <div key={entry.slot.key} className="strip-slot empty" style={{ flex: '0 0 90px' }}>
                {entry.slot.label ?? humanizeKey(entry.slot.key)}
                <span className="muted">empty</span>
              </div>
            );
          }
          filledIndex++;
          const index = filledIndex;
          const clip = entry.clip;
          const media = state.project.media.find((m) => m.id === clip.mediaId);
          const d = media?.durationS;
          const selected = state.selectedClip === index;
          const trim = d !== undefined && media?.kind === 'video' ? clipTrim(clip, entry.slot, d) : null;
          return (
            <div
              key={entry.slot.key}
              className={`strip-slot ${selected ? 'selected' : ''}`}
              style={{ flex: `${Math.max(0.5, entry.window.endS - entry.window.startS)} 1 0` }}
              draggable
              onDragStart={() => setDragFrom(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragFrom !== null && dragFrom !== index) store.dispatch({ type: 'clip/move', from: dragFrom, to: index });
                setDragFrom(null);
              }}
              onClick={() => {
                store.dispatch({ type: 'clip/select', index });
                store.dispatch({ type: 'playhead/set', t: entry.window?.startS ?? 0 });
              }}
            >
              <div className="strip-title">
                {index + 1}. {media?.originalName ?? clip.mediaId}
              </div>
              <div className="muted">
                {formatTime(entry.window.startS)}–{formatTime(entry.window.endS)}
              </div>
              {selected && (
                <div className="strip-tools" onClick={(e) => e.stopPropagation()}>
                  <button aria-label="Move earlier" onClick={() => store.dispatch({ type: 'clip/move', from: index, to: index - 1 })}>
                    ◀
                  </button>
                  <button aria-label="Move later" onClick={() => store.dispatch({ type: 'clip/move', from: index, to: index + 1 })}>
                    ▶
                  </button>
                  <button aria-label="Remove from strip" onClick={() => store.dispatch({ type: 'clip/remove', index })}>
                    ✕
                  </button>
                  {trim && (
                    <span className="trim">
                      In{' '}
                      <SecondsField label="In point (s)" value={trim.inS} onCommit={(v) => store.dispatch({ type: 'clip/trim', index, trim: { inS: v, outS: trim.outS }, edited: 'in' })} />
                      Out{' '}
                      <SecondsField label="Out point (s)" value={trim.outS} onCommit={(v) => store.dispatch({ type: 'clip/trim', index, trim: { inS: trim.inS, outS: v }, edited: 'out' })} />
                      <span className="muted">of {d?.toFixed(1)} s</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div className="playhead" style={{ left: `${(state.playheadS / total) * 100}%` }} />
      </div>
    </section>
  );
}

/** A seconds box that commits on Enter or when it loses focus (not on every key). Escape restores. */
function SecondsField({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = Number(draft.replace(',', '.'));
    setDraft(null);
    if (Number.isFinite(v) && Math.abs(v - value) > 1e-6) onCommit(v);
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      value={draft ?? value.toFixed(2)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setDraft(null);
      }}
    />
  );
}

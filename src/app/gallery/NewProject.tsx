// New-project flow (B9): pick or create a brand kit, pick a template from the
// gallery (filtered by use case, live 3-second previews), then open the editor
// with the brand kit prefilled.

import { useEffect, useMemo, useRef, useState } from 'react';
import { BUNDLED_FONT_FAMILIES, DEFAULT_DRAFT, kitToDraft, validateDraft, type BrandKitFile, type BrandKitLibrary, type KitDraft } from '../../brand/kit';
import type { TemplateEntry } from '../../templates/registry';
import { filterTemplates, previewInputs, previewTime, USE_CASES, useCaseCounts, isUseCaseId, type UseCaseId } from './gallery-model';
import './gallery.css';

export interface NewProjectChoice {
  kit: BrandKitFile | null;
  template: TemplateEntry;
  projectName: string;
}

export interface NewProjectProps {
  templates: TemplateEntry[];
  library: BrandKitLibrary | null;
  onCreate: (choice: NewProjectChoice) => void;
  onCancel?: () => void;
}

export function NewProject({ templates, library, onCreate, onCancel }: NewProjectProps) {
  const [kits, setKits] = useState<BrandKitFile[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [kitId, setKitId] = useState<string>('');
  const [editing, setEditing] = useState<{ id?: string; draft: KitDraft } | null>(null);
  const [useCase, setUseCase] = useState<UseCaseId | 'all'>('all');
  const [projectName, setProjectName] = useState('');

  const reload = async (select?: string) => {
    if (!library) return;
    const r = await library.list();
    setKits(r.kits);
    setErrors(r.errors);
    if (select) setKitId(select);
  };
  useEffect(() => {
    void reload();
  }, [library]);

  const kit = kits.find((k) => k.id === kitId) ?? null;
  const theme = kit ? { primary: kit.primary, ...(kit.secondary ? { secondary: kit.secondary } : {}), font: kit.font } : undefined;
  const counts = useMemo(() => useCaseCounts(templates.map((t) => t.manifest)), [templates]);
  const shown = filterTemplates(templates, useCase);

  return (
    <div className="newproject">
      <header>
        <h1>New project</h1>
        {onCancel && <button onClick={onCancel}>Back</button>}
      </header>

      <section className="step">
        <h2>1. Client and brand kit</h2>
        {!library && <p className="warn">Browser storage is not available, so brand kits cannot be saved here.</p>}
        <div className="kits">
          <label className={`kit ${kitId === '' ? 'selected' : ''}`}>
            <input type="radio" name="kit" checked={kitId === ''} onChange={() => setKitId('')} />
            <span>No brand kit</span>
          </label>
          {kits.map((k) => (
            <label key={k.id} className={`kit ${kitId === k.id ? 'selected' : ''}`}>
              <input type="radio" name="kit" checked={kitId === k.id} onChange={() => setKitId(k.id)} />
              <span className="swatch" style={{ background: k.primary }} />
              {k.secondary && <span className="swatch" style={{ background: k.secondary }} />}
              <span lang="am" dir="auto">
                {k.clientName}
              </span>
              <button className="small" onClick={(e) => { e.preventDefault(); setEditing({ id: k.id, draft: kitToDraft(k) }); }}>
                Edit
              </button>
            </label>
          ))}
          {library && (
            <button onClick={() => setEditing({ draft: { ...DEFAULT_DRAFT } })}>+ New brand kit</button>
          )}
        </div>
        {errors.map((e) => (
          <p key={e} className="warn">{e}</p>
        ))}
        {editing && library && (
          <KitForm
            initial={editing.draft}
            hasLogo={editing.id ? Boolean(kits.find((k) => k.id === editing.id)?.logo) : false}
            onCancel={() => setEditing(null)}
            onSave={async (draft, logo) => {
              const opts: { id?: string; logo?: File | null } = { logo };
              if (editing.id) opts.id = editing.id;
              const saved = await library.save(draft, opts);
              setEditing(null);
              await reload(saved.id);
            }}
          />
        )}
        <label className="field">
          Project name
          <input value={projectName} placeholder={kit ? `${kit.clientName} promo` : 'Client name, promo'} dir="auto" onChange={(e) => setProjectName(e.target.value)} />
        </label>
      </section>

      <section className="step">
        <h2>2. Template</h2>
        <div className="usecases" role="group" aria-label="Filter by use case">
          {(['all', ...USE_CASES.map((u) => u.id)] as const).map((id) => (
            <button key={id} className={useCase === id ? 'on' : ''} onClick={() => setUseCase(id === 'all' || isUseCaseId(id) ? id : 'all')}>
              {id === 'all' ? 'All' : USE_CASES.find((u) => u.id === id)?.label} ({counts.get(id) ?? 0})
            </button>
          ))}
        </div>
        {shown.length === 0 && <p className="muted">No template for this use case yet.</p>}
        <div className="cards">
          {shown.map((t) => (
            <TemplateCard key={t.manifest.id} entry={t} theme={theme} onPick={() => onCreate({ kit, template: t, projectName: projectName.trim() || (kit ? `${kit.clientName} promo` : 'New project') })} />
          ))}
        </div>
      </section>
    </div>
  );
}

const CARD_SCALE = 0.2;

function TemplateCard({ entry, theme, onPick }: { entry: TemplateEntry; theme: ReturnType<typeof previewInputs>['theme'] | undefined; onPick: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const inputs = previewInputs(entry.manifest, theme);
    const started = performance.now();
    let raf = 0;
    const frame = () => {
      const t = previewTime(entry.manifest, (performance.now() - started) / 1000);
      try {
        ctx.setTransform(CARD_SCALE, 0, 0, CARD_SCALE, 0, 0);
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, entry.manifest.format.width, entry.manifest.format.height);
        entry.scene.render(ctx, t, inputs);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [entry, theme]);
  const m = entry.manifest;
  return (
    <div className="card">
      <canvas ref={canvas} width={m.format.width * CARD_SCALE} height={m.format.height * CARD_SCALE} aria-label={`Preview of ${m.name}`} />
      <div className="card-name">{m.name}</div>
      <div className="tags">
        {m.tags.map((tag) => (
          <span key={tag} className="tag">
            {tag}
          </span>
        ))}
      </div>
      <div className="muted">
        {m.format.variable ? `${m.format.variable.minDuration}–${m.format.duration}` : m.format.duration} s · up to {m.slots.filter((s) => s.type === 'media').length} clips
      </div>
      {error && <div className="bad">Preview failed: {error}</div>}
      <button className="primary" onClick={onPick}>
        Use this template
      </button>
    </div>
  );
}

function KitForm({ initial, hasLogo, onSave, onCancel }: { initial: KitDraft; hasLogo: boolean; onSave: (d: KitDraft, logo: File | null | undefined) => Promise<void>; onCancel: () => void }) {
  const [d, setD] = useState<KitDraft>(initial);
  const [logo, setLogo] = useState<File | null | undefined>(undefined);
  const [busy, setBusy] = useState('');
  const problems = validateDraft(d);
  const set = (patch: Partial<KitDraft>) => setD({ ...d, ...patch });
  return (
    <form
      className="kitform"
      onSubmit={(e) => {
        e.preventDefault();
        if (Object.keys(problems).length > 0) return;
        setBusy('Saving…');
        onSave(d, logo).catch((err: unknown) => setBusy(`Not saved: ${err instanceof Error ? err.message : String(err)}`));
      }}
    >
      <label className="field">
        Client name *
        <input value={d.clientName} dir="auto" onChange={(e) => set({ clientName: e.target.value })} />
        {problems.clientName && <span className="warn">{problems.clientName}</span>}
      </label>
      <div className="row">
        <label className="field">
          Primary colour
          <input type="color" value={d.primary} onChange={(e) => set({ primary: e.target.value })} />
        </label>
        <label className="field">
          Secondary colour
          <input type="color" value={d.secondary || '#ffffff'} onChange={(e) => set({ secondary: e.target.value })} />
        </label>
        <label className="field">
          Font
          <select value={d.font} onChange={(e) => set({ font: e.target.value })}>
            {BUNDLED_FONT_FAMILIES.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        Phone number
        <input value={d.phone ?? ''} inputMode="tel" onChange={(e) => set({ phone: e.target.value })} />
        {problems.phone && <span className="warn">{problems.phone}</span>}
      </label>
      <label className="field">
        Address line
        <input value={d.address ?? ''} dir="auto" onChange={(e) => set({ address: e.target.value })} />
        {problems.address && <span className="warn">{problems.address}</span>}
      </label>
      <label className="field">
        Logo {hasLogo && logo === undefined && <span className="muted">(kept; choose a file to replace it)</span>}
        <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => setLogo(e.target.files?.[0] ?? undefined)} />
        {hasLogo && (
          <button type="button" className="small" onClick={() => setLogo(null)}>
            Remove logo
          </button>
        )}
      </label>
      <div className="row">
        <button type="submit" className="primary" disabled={Object.keys(problems).length > 0}>
          Save brand kit
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        <span className="muted">{busy}</span>
      </div>
    </form>
  );
}

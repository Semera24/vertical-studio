// Showcase mode screen (B10): logo, up to three photos, business name, phone,
// use case → a watermarked draft, optionally exported right away.

import { useState } from 'react';
import type { Manifest } from '../../templates/manifest';
import { chooseShowcaseTemplate, MAX_SHOWCASE_PHOTOS } from '../../showcase/showcase';
import { USE_CASES } from '../gallery/gallery-model';
import { makeImage } from '../generated-media';
import '../gallery/gallery.css';

export interface ShowcaseForm {
  businessName: string;
  phone: string;
  tag: string;
  logo: File | null;
  photos: File[];
  primary: string;
  exportNow: boolean;
}

export interface ShowcaseScreenProps {
  manifests: Manifest[];
  testTools: boolean;
  onBuild: (form: ShowcaseForm) => Promise<string | null>;
  onCancel: () => void;
}

export function ShowcaseScreen({ manifests, testTools, onBuild, onCancel }: ShowcaseScreenProps) {
  const [f, setF] = useState<ShowcaseForm>({ businessName: '', phone: '', tag: 'restaurant', logo: null, photos: [], primary: '', exportNow: true });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const choice = chooseShowcaseTemplate(manifests, f.tag);
  const set = (patch: Partial<ShowcaseForm>) => setF({ ...f, ...patch });
  const ready = f.businessName.trim() !== '' && f.phone.trim() !== '' && choice !== null;

  const fillTest = async () => {
    set({
      businessName: f.businessName || 'ሰላም ካፌ',
      phone: f.phone || '0911 23 45 67',
      logo: await makeImage('logo.png', 400, 400, '#1abc9c', 'LOGO'),
      photos: [await makeImage('photo-1.png', 1200, 900, '#e67e22', 'PHOTO 1'), await makeImage('photo-2.png', 900, 1200, '#8e44ad', 'PHOTO 2'), await makeImage('photo-3.png', 1080, 1080, '#2980b9', 'PHOTO 3')],
    });
  };

  return (
    <div className="newproject">
      <header>
        <h1>Showcase</h1>
        <button onClick={onCancel}>Back</button>
      </header>
      <p className="muted">A draft video for a business that has not asked yet. It carries a &quot;sample&quot; watermark that you can turn off later.</p>
      <section className="step">
        <label className="field">
          Business name *
          <input value={f.businessName} dir="auto" onChange={(e) => set({ businessName: e.target.value })} />
        </label>
        <label className="field">
          Phone number *
          <input value={f.phone} inputMode="tel" onChange={(e) => set({ phone: e.target.value })} />
        </label>
        <label className="field">
          Kind of business
          <select value={f.tag} onChange={(e) => set({ tag: e.target.value })}>
            {USE_CASES.map((u) => (
              <option key={u.id} value={u.tags[0]}>
                {u.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Logo (optional)
          <input type="file" accept="image/*" onChange={(e) => set({ logo: e.target.files?.[0] ?? null })} />
          {f.logo && <span className="muted">{f.logo.name}</span>}
        </label>
        <label className="field">
          Photos (up to {MAX_SHOWCASE_PHOTOS})
          <input type="file" accept="image/*" multiple onChange={(e) => set({ photos: Array.from(e.target.files ?? []) })} />
          {f.photos.length > 0 && <span className="muted">{f.photos.map((p) => p.name).join(', ')}</span>}
          {f.photos.length > MAX_SHOWCASE_PHOTOS && <span className="warn">Only the first {MAX_SHOWCASE_PHOTOS} are used.</span>}
        </label>
        <label className="field">
          Brand colour (optional)
          <span className="row">
            <input type="color" value={f.primary || '#c0392b'} onChange={(e) => set({ primary: e.target.value })} />
            {f.primary && (
              <button type="button" className="small" onClick={() => set({ primary: '' })}>
                Use the template colour
              </button>
            )}
          </span>
        </label>
        <label>
          <input type="checkbox" checked={f.exportNow} onChange={(e) => set({ exportNow: e.target.checked })} /> Export the MP4 right away
        </label>
        <p className="muted">{choice ? `Template: ${choice.reason}` : 'No template can make a showcase yet.'}</p>
        <div className="row">
          <button
            className="primary"
            disabled={!ready || busy}
            onClick={() => {
              setBusy(true);
              setMessage('Building the draft…');
              void onBuild(f).then((err) => {
                setBusy(false);
                setMessage(err ?? '');
              });
            }}
          >
            Build the showcase
          </button>
          {testTools && (
            <button type="button" onClick={() => void fillTest()}>
              Use generated test images
            </button>
          )}
          <span className="muted">{message}</span>
        </div>
      </section>
    </div>
  );
}

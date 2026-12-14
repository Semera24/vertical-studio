import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { formatExportLog } from '../export/job';
import { BrandKitLibrary, kitOfProject, projectFromKit } from '../brand/kit';
import { openKitStore } from '../brand/opfs-kit-store';
import { newProject, type Project } from '../project/schema';
import { loadRegistry, type TemplateEntry } from '../templates/registry';
import { Editor } from './editor/Editor';
import { EditorServices } from './editor/services';
import { createStore, initialState, type Store } from './editor/store';
import { browserCapabilities, copyText, loadedFonts } from './startup/browser-capabilities';
import { DiagnosticsLog, exportAllowed, runStartupChecks, type Capabilities, type CheckResult } from './startup/checks';
import { StartupScreen } from './startup/StartupScreen';
import { NewProject, type NewProjectChoice } from './gallery/NewProject';
import { ShowcaseScreen, type ShowcaseForm } from './showcase/ShowcaseScreen';
import { buildShowcaseProject, chooseShowcaseTemplate, MAX_SHOWCASE_PHOTOS } from '../showcase/showcase';
import { safeFileName } from './editor/services';

const DEFAULT_TEMPLATE = 'cafe-promo-01';
const APP_VERSION = '0.0.0 (dev)';

const log = new DiagnosticsLog();
window.addEventListener('error', (e) => log.add('error', `${e.message} at ${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => log.add('error', `Unhandled: ${e.reason instanceof Error ? e.reason.message : String(e.reason)}`));

function watchExports(store: Store): void {
  let last = store.getState().exportStatus.state;
  store.subscribe(() => {
    const s = store.getState().exportStatus;
    if (s.state === last) return;
    last = s.state;
    if (s.state === 'done') log.add('info', `Export done, ${s.bytes} bytes. ${formatExportLog(s.log).split('\n').slice(0, 6).join(' | ')}`);
    if (s.state === 'failed') log.add('error', `Export failed: ${s.message}`);
    if (s.state === 'canceled') log.add('info', 'Export canceled');
  });
}

function withFakeFailure(caps: Capabilities, id: string | null): Capabilities {
  const fail = async (): Promise<never> => {
    throw new Error(`Simulated failure (?fakefail=${id ?? ''})`);
  };
  switch (id) {
    case 'h264-encode':
      return { ...caps, h264Encode: fail };
    case 'aac-encode':
      return { ...caps, aacEncode: fail };
    case 'fonts':
      return { ...caps, fonts: fail };
    case 'opfs':
      return { ...caps, opfs: fail };
    case 'hevc-decode':
      return { ...caps, hevcDecode: fail };
    default:
      return caps;
  }
}

interface Session {
  id: number;
  store: Store;
  services: EditorServices;
  template: TemplateEntry;
}

let sessionCounter = 0;

/** Opens a session for a template: a store, services on the current project folder, and optionally a given project. */
async function openSession(template: TemplateEntry, project?: Project): Promise<Session> {
  const store = createStore(initialState(project ?? newProject('New project', template.manifest.id), template.manifest));
  const services = new EditorServices(store);
  await services.init();
  watchExports(store);
  return { id: ++sessionCounter, store, services, template };
}

interface AppProps {
  initial: Session;
  templates: TemplateEntry[];
  library: BrandKitLibrary | null;
  testTools: boolean;
  skipChecks: boolean;
  /** Test mode only: make this probe fail, to see the blocked screens (`?test&fakefail=aac-encode`). */
  fakeFail: string | null;
}

function App({ initial, templates, library, testTools, skipChecks, fakeFail }: AppProps) {
  const [session, setSession] = useState<Session>(initial);
  const [results, setResults] = useState<CheckResult[] | null>(null);
  const [view, setView] = useState<'start' | 'new' | 'showcase' | 'editor'>(skipChecks ? 'editor' : 'start');
  const run = useCallback(() => {
    setResults(null);
    void runStartupChecks(withFakeFailure(browserCapabilities(), fakeFail)).then((r) => {
      setResults(r);
      for (const c of r) if (c.status === 'fail') log.add('warn', `Startup check failed: ${c.label}: ${c.detail}`);
    });
  }, [fakeFail]);
  useEffect(run, [run]);
  useEffect(() => {
    if (testTools) Object.assign(window, { editor: { store: session.store, services: session.services, log, library } });
  }, [session, testTools, library]);

  const create = async (choice: NewProjectChoice) => {
    if (!replaceOk(choice.projectName)) return;
    const next = await openSession(choice.template, projectFromKit(choice.kit, choice.template.manifest, choice.projectName));
    await next.services.save();
    const logo = choice.kit && library ? await library.logoFile(choice.kit) : null;
    if (logo) await next.services.importFiles([logo]);
    setSession(next);
    setView('editor');
  };

  const replaceOk = (nextName: string): boolean => {
    const current = session.store.getState().project;
    return current.media.length === 0 || window.confirm(`Start "${nextName}"? The current project "${current.name}" is replaced (only one project is kept in browser storage for now).`);
  };

  /** Showcase: pick the template by the rule, build the draft, attach the files, optionally export. Returns an error message or null. */
  const buildShowcase = async (form: ShowcaseForm): Promise<string | null> => {
    const choice = chooseShowcaseTemplate(
      templates.map((t) => t.manifest),
      form.tag,
    );
    const template = choice ? templates.find((t) => t.manifest.id === choice.manifest.id) : undefined;
    if (!choice || !template) return 'No template can make a showcase.';
    const photos = form.photos.slice(0, MAX_SHOWCASE_PHOTOS).map((file, i) => ({ id: `showcase-photo-${i + 1}`, name: `${i + 1}-${safeFileName(file.name)}`, file }));
    const logo = form.logo ? { id: 'showcase-logo', name: `logo-${safeFileName(form.logo.name)}`, file: form.logo } : null;
    const r = buildShowcaseProject(choice.manifest, { businessName: form.businessName, phone: form.phone, tag: form.tag, logo, photos, ...(form.primary ? { primary: form.primary } : {}) });
    if (!r.ok) return r.error;
    if (!replaceOk(r.project.name)) return 'Canceled.';
    log.add('info', `Showcase: ${choice.reason} ${r.notes.join(' ')}`);
    const next = await openSession(template, r.project);
    await next.services.save();
    await next.services.attachFiles([...photos, ...(logo ? [logo] : [])]);
    setSession(next);
    setView('editor');
    if (form.exportNow) void next.services.exportVideo();
    return null;
  };

  if (view === 'showcase') {
    return <ShowcaseScreen manifests={templates.map((t) => t.manifest)} testTools={testTools} onBuild={buildShowcase} onCancel={() => setView('start')} />;
  }
  if (view === 'start') {
    return (
      <StartupScreen
        results={results}
        copy={copyText}
        onRerun={run}
        onContinue={() => setView('editor')}
        onNewProject={() => setView('new')}
        onShowcase={() => setView('showcase')}
        report={() => {
          const s = session.store.getState();
          return {
            appVersion: APP_VERSION,
            createdAt: new Date().toISOString(),
            userAgent: navigator.userAgent,
            log: log.lines(),
            extra: [`Template: ${s.manifest.id}`, `Media in project: ${s.project.media.length}`, `Export status: ${s.exportStatus.state}`],
          };
        }}
      />
    );
  }
  if (view === 'new') {
    return <NewProject templates={templates} library={library} onCreate={(c) => void create(c)} onCancel={() => setView('start')} />;
  }
  return (
    <Editor
      key={session.id}
      store={session.store}
      services={session.services}
      template={session.template}
      exportSupported={results ? exportAllowed(results) : null}
      testTools={testTools}
      header={
        <>
          <button className="small" onClick={() => setView('new')}>
            New project
          </button>
          <button className="small" onClick={() => setView('showcase')}>
            Showcase
          </button>
          <button className="small" onClick={() => setView('start')}>
            Checks and diagnostics
          </button>
        </>
      }
    />
  );
}

async function start(root: HTMLElement): Promise<void> {
  const params = new URLSearchParams(location.search);
  const registry = loadRegistry();
  for (const e of registry.errors) log.add('error', `Template: ${e}`);
  const fallback = registry.templates.get(params.get('template') ?? DEFAULT_TEMPLATE) ?? registry.templates.values().next().value;
  if (!fallback) {
    root.textContent = `No templates could be loaded. ${registry.errors.join(' ')}`;
    return;
  }
  await loadedFonts();
  let session = await openSession(fallback);
  if (!params.has('fresh') && !params.has('template')) {
    // Reopen the saved project with its own template.
    const savedId = await session.services.savedTemplateId();
    const saved = savedId ? registry.templates.get(savedId) : undefined;
    if (saved && saved !== fallback) session = await openSession(saved);
  }
  if (!params.has('fresh')) await session.services.loadSaved();
  const kitStore = await openKitStore();
  const library = kitStore ? new BrandKitLibrary(kitStore) : null;
  // The brand logo lives in the kit, so re-attach it after a reload.
  const kit = library ? kitOfProject(session.store.getState().project, (await library.list()).kits) : null;
  const logo = kit && library ? await library.logoFile(kit) : null;
  if (logo) await session.services.importFiles([logo]);
  createRoot(root).render(
    <StrictMode>
      <App
        initial={session}
        templates={[...registry.templates.values()]}
        library={library}
        testTools={params.has('test')}
        skipChecks={params.has('skipchecks')}
        fakeFail={params.has('test') ? params.get('fakefail') : null}
      />
    </StrictMode>,
  );
}

const rootElement = document.getElementById('root');
if (rootElement) void start(rootElement);

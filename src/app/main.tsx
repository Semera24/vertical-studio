import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { formatExportLog } from '../export/job';
import { newProject } from '../project/schema';
import { loadRegistry, type TemplateEntry } from '../templates/registry';
import { Editor } from './editor/Editor';
import { EditorServices } from './editor/services';
import { createStore, initialState, type Store } from './editor/store';
import { browserCapabilities, copyText, loadedFonts } from './startup/browser-capabilities';
import { DiagnosticsLog, exportAllowed, runStartupChecks, type Capabilities, type CheckResult } from './startup/checks';
import { StartupScreen } from './startup/StartupScreen';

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

interface AppProps {
  store: Store;
  services: EditorServices;
  template: TemplateEntry;
  testTools: boolean;
  skipChecks: boolean;
  /** Test mode only: make this probe fail, to see the blocked screens (`?test&fakefail=aac-encode`). */
  fakeFail: string | null;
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

function App({ store, services, template, testTools, skipChecks, fakeFail }: AppProps) {
  const [results, setResults] = useState<CheckResult[] | null>(null);
  const [view, setView] = useState<'start' | 'editor'>(skipChecks ? 'editor' : 'start');
  const run = useCallback(() => {
    setResults(null);
    void runStartupChecks(withFakeFailure(browserCapabilities(), fakeFail)).then((r) => {
      setResults(r);
      for (const c of r) if (c.status === 'fail') log.add('warn', `Startup check failed: ${c.label}: ${c.detail}`);
    });
  }, [fakeFail]);
  useEffect(run, [run]);
  if (view === 'start') {
    return (
      <StartupScreen
        results={results}
        copy={copyText}
        onRerun={run}
        onContinue={() => setView('editor')}
        report={() => {
          const s = store.getState();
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
  return (
    <Editor
      store={store}
      services={services}
      template={template}
      exportSupported={results ? exportAllowed(results) : null}
      testTools={testTools}
      header={
        <button className="small" onClick={() => setView('start')}>
          Checks and diagnostics
        </button>
      }
    />
  );
}

async function start(root: HTMLElement): Promise<void> {
  const params = new URLSearchParams(location.search);
  const registry = loadRegistry();
  for (const e of registry.errors) log.add('error', `Template: ${e}`);
  const template = registry.templates.get(params.get('template') ?? DEFAULT_TEMPLATE) ?? registry.templates.values().next().value;
  if (!template) {
    root.textContent = `No templates could be loaded. ${registry.errors.join(' ')}`;
    return;
  }
  await loadedFonts();
  const store = createStore(initialState(newProject('New project', template.manifest.id), template.manifest));
  const services = new EditorServices(store);
  await services.init();
  if (!params.has('fresh')) await services.loadSaved();
  watchExports(store);
  createRoot(root).render(
    <StrictMode>
      <App store={store} services={services} template={template} testTools={params.has('test')} skipChecks={params.has('skipchecks')} fakeFail={params.has('test') ? params.get('fakefail') : null} />
    </StrictMode>,
  );
  if (params.has('test')) Object.assign(window, { editor: { store, services, log } });
}

const rootElement = document.getElementById('root');
if (rootElement) void start(rootElement);

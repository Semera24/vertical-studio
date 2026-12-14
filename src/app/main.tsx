import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { newProject } from '../project/schema';
import { loadRegistry } from '../templates/registry';
import { Editor } from './editor/Editor';
import { EditorServices } from './editor/services';
import { createStore, initialState } from './editor/store';
import { loadFonts } from './fonts';

const DEFAULT_TEMPLATE = 'cafe-promo-01';

async function start(root: HTMLElement): Promise<void> {
  const params = new URLSearchParams(location.search);
  const registry = loadRegistry();
  const template = registry.templates.get(params.get('template') ?? DEFAULT_TEMPLATE) ?? registry.templates.values().next().value;
  if (!template) {
    root.textContent = `No templates could be loaded. ${registry.errors.join(' ')}`;
    return;
  }
  await loadFonts();
  const store = createStore(initialState(newProject('New project', template.manifest.id), template.manifest));
  const services = new EditorServices(store);
  await services.init();
  if (!params.has('fresh')) await services.loadSaved();
  createRoot(root).render(
    <StrictMode>
      <Editor store={store} services={services} template={template} exportSupported={null} testTools={params.has('test')} />
    </StrictMode>,
  );
  if (params.has('test')) Object.assign(window, { editor: { store, services } });
}

const rootElement = document.getElementById('root');
if (rootElement) void start(rootElement);

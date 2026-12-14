import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// Placeholder until task B3. The spikes live in spikes/ and run on their own.
function App() {
  return <p>Vertical Studio: not built yet. See spikes/ for the proof pages.</p>;
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

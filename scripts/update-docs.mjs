// Rewrites generated docs (docs/manifest.md). Cross-platform: sets UPDATE_DOCS
// for the vitest run without shell-specific syntax.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const vitest = fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url));
const result = spawnSync(process.execPath, [vitest, 'run', 'tests/manifest-doc.test.ts'], {
  stdio: 'inherit',
  env: { ...process.env, UPDATE_DOCS: '1' },
});
process.exit(result.status ?? 1);

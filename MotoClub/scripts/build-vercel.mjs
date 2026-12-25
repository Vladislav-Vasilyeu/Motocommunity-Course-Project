import { spawnSync } from 'node:child_process';

// Vercel routes /api and /socket.io to the backend under the same public host.
// Never bake a developer's localhost or a separate API origin into this bundle.
const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_API_URL: '' },
  shell: process.platform === 'win32',
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);

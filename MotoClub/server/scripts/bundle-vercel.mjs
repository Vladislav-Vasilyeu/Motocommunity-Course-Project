import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

// Flatten our ESM source graph before Vercel packages the Express service.
// Keep dependencies external so their own package metadata controls their format.
await build({
  absWorkingDir: fileURLToPath(new URL('../', import.meta.url)),
  entryPoints: ['src/vercel.ts'],
  outfile: 'dist/vercel.mjs',
  bundle: true,
  packages: 'external',
  platform: 'node',
  target: 'node24',
  format: 'esm',
  logLevel: 'info',
});

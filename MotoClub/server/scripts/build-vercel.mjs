import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const serverDirectory = fileURLToPath(new URL('../', import.meta.url));

function runNpm(script, env) {
  if (script === 'db:deploy' && env.CLOUD_DATABASE_TRANSPORT === 'neon') {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('./migrate-neon.mjs', import.meta.url))], {
      cwd: serverDirectory, env, stdio: 'inherit',
    });
    if (result.error) throw result.error;
    return result.status ?? 1;
  }
  // npm_execpath avoids a shell on Windows too when npm launched this process.
  const npmCli = env.npm_execpath;
  const command = npmCli ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const args = npmCli ? [npmCli, 'run', script] : ['run', script];
  const result = spawnSync(command, args, {
    cwd: serverDirectory,
    env,
    stdio: 'inherit',
    shell: !npmCli && process.platform === 'win32',
  });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

export function buildBackend({ env = process.env, run = runNpm } = {}) {
  if (env.VERCEL_ENV === 'production' && env.RUN_DATABASE_MIGRATIONS === 'true') {
    const status = run('db:deploy', env);
    if (status !== 0) return status;
  }
  // Keep Prisma generation and TypeScript compilation in the existing build.
  const status = run('build', env);
  if (status !== 0) return status;
  const bundleStatus = run('build:vercel-bundle', env);
  if (bundleStatus !== 0) return bundleStatus;
  if (env.VERCEL_ENV === 'production' && env.BOOTSTRAP_ADMIN === 'true') {
    return run('admin:create', env);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = buildBackend();
}

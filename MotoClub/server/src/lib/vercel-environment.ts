/** Fail before accepting requests instead of saving uploads on ephemeral disk. */
export function validateVercelEnvironment(env: NodeJS.ProcessEnv = process.env) {
  if (env.VERCEL !== '1') return;
  const missing = ['DATABASE_URL', 'AUTH_SECRET', 'CLIENT_ORIGIN', 'CRON_SECRET', 'BLOB_READ_WRITE_TOKEN']
    .filter(key => !env[key]?.trim());
  if (missing.length) throw new Error(`Missing Vercel environment variables: ${missing.join(', ')}`);
  if ((env.AUTH_SECRET?.length ?? 0) < 32 || (env.CRON_SECRET?.length ?? 0) < 32)
    throw new Error('AUTH_SECRET and CRON_SECRET must each have at least 32 characters');
  const origin = URL.parse(env.CLIENT_ORIGIN!);
  if (!origin || origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash)
    throw new Error('CLIENT_ORIGIN must be the HTTPS origin of this deployment');
  if (env.MEDIA_STORAGE !== 'blob') throw new Error('Vercel requires MEDIA_STORAGE=blob and a private Blob store');
}

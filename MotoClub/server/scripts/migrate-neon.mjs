import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// Neon exposes the PostgreSQL wire protocol at wss://<database-host>/v2.
// The Prisma migration engine still runs unchanged, against a loopback bridge.
export async function migrateNeon(env = process.env) {
  if (env.VERCEL_ENV !== 'production' || env.RUN_DATABASE_MIGRATIONS !== 'true' || env.CLOUD_DATABASE_TRANSPORT !== 'neon') {
    throw new Error('Neon migration bridge requires the explicit production migration flags.');
  }
  const remote = new URL(env.DIRECT_DATABASE_URL || env.DATABASE_URL);
  if (!remote.hostname.endsWith('.neon.tech') || !['postgres:', 'postgresql:'].includes(remote.protocol)) {
    throw new Error('Neon migration bridge requires a Neon PostgreSQL hostname.');
  }
  const connections = new Set();
  const server = createServer((socket) => {
    socket.pause();
    const ws = new WebSocket(`wss://${remote.hostname}/v2`);
    ws.binaryType = 'arraybuffer';
    const connection = { socket, ws };
    connections.add(connection);
    const timer = setTimeout(() => { socket.destroy(); ws.close(); }, 20_000);
    const close = () => { clearTimeout(timer); connections.delete(connection); socket.destroy(); ws.close(); };
    ws.addEventListener('open', () => { clearTimeout(timer); socket.resume(); });
    ws.addEventListener('message', ({ data }) => {
      if (!(data instanceof ArrayBuffer)) { close(); return; }
      if (!socket.write(Buffer.from(data))) {
        // Native WebSocket cannot pause incoming frames. Bound queued output.
        if (socket.writableLength > 8 * 1024 * 1024) close();
      }
    });
    ws.addEventListener('error', close);
    ws.addEventListener('close', () => { clearTimeout(timer); connections.delete(connection); socket.end(); });
    socket.on('data', (data) => {
      if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 8 * 1024 * 1024) { close(); return; }
      ws.send(data);
    });
    socket.on('error', close);
    socket.on('close', close);
  });
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolveListen);
  });
  try {
    const local = new URL(remote);
    local.hostname = '127.0.0.1';
    local.port = String(server.address().port);
    // Only the loopback leg is plaintext. The remote connection always uses TLS/WSS.
    for (const key of ['sslmode', 'sslcert', 'sslrootcert', 'sslidentity', 'sslpassword', 'channel_binding']) local.searchParams.delete(key);
    local.searchParams.set('sslmode', 'disable');
    const status = await new Promise((resolveExit, reject) => {
      const child = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/prisma/build/index.js', import.meta.url)), 'migrate', 'deploy'], {
        cwd: fileURLToPath(new URL('../', import.meta.url)),
        env: { ...env, DATABASE_URL: local.href, DIRECT_DATABASE_URL: local.href },
        stdio: 'inherit',
      });
      child.once('error', reject);
      child.once('exit', (code) => resolveExit(code ?? 1));
    });
    return status;
  } finally {
    for (const { socket, ws } of connections) { socket.destroy(); ws.close(); }
    await new Promise((done) => server.close(done));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { process.exitCode = await migrateNeon(); }
  catch { console.error('Neon migration bridge failed. Check connectivity and configuration.'); process.exitCode = 1; }
}

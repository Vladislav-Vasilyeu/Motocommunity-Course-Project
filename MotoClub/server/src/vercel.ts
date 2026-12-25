import './load-env.js';
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { attachRealtime } from './services/realtime.js';
import { validateVercelEnvironment } from './lib/vercel-environment.js';

validateVercelEnvironment();
const server = createServer(createApp());
attachRealtime(server);

// Vercel owns the listener and function lifetime. Account deletion runs via Cron.
// Export the HTTP server so Socket.IO can handle WebSocket upgrades as well.
export default server;

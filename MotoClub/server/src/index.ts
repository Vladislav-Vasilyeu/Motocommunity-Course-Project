import "./load-env.js";
import { createApp } from "./app.js";
import { prisma } from "./db/client.js";
import { createServer } from "node:http";
import { attachRealtime } from "./services/realtime.js";
import { startAccountDeletionCleanup } from './services/account-deletion.service.js';

const port = Number(process.env.PORT ?? 3000);
const app = createApp();

const server = createServer(app);
const realtime = attachRealtime(server);
const stopDeletionCleanup = startAccountDeletionCleanup();
server.listen(port, () => {
  console.log(`MotoClub API is listening on port ${port}`);
});

async function shutdown() {
  stopDeletionCleanup();
  realtime.close();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

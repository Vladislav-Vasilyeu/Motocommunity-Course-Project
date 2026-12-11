import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "../generated/prisma/client.js";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is required to start the API");
}

// Each cloud instance owns a pool: keep the per-instance connection count small.
const poolConfig = {
  connectionString,
  ...(process.env.VERCEL === '1' ? { max: 2, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000, allowExitOnIdle: true } : {}),
};
const adapter = process.env.CLOUD_DATABASE_TRANSPORT === 'neon'
  ? new PrismaNeon(poolConfig)
  : new PrismaPg(poolConfig);

export const prisma = new PrismaClient({ adapter });

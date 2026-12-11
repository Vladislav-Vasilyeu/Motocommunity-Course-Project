import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is required to start the API");
}

// Each cloud instance owns a pool: keep the per-instance connection count small.
const adapter = new PrismaPg({
  connectionString,
  ...(process.env.VERCEL === '1' ? { max: 2, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000, allowExitOnIdle: true } : {}),
});

export const prisma = new PrismaClient({ adapter });

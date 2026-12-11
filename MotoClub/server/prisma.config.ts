import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { defineConfig, env } from "prisma/config";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Managed PostgreSQL may provide a separate direct URL for migrations.
    url: process.env.DIRECT_DATABASE_URL || env("DATABASE_URL"),
  },
});

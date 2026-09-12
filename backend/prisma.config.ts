import "dotenv/config";
import { defineConfig } from "prisma/config";

// Prisma 7 loads CLI configuration from this file. Unlike v6, the CLI no longer
// auto-reads `.env`, so we import "dotenv/config" above. The datasource URL lives
// here (not in schema.prisma). The fallback keeps `prisma generate` working even
// when DATABASE_URL is unset, because generate never connects to the database —
// only `migrate`/`studio` do, and those require a real DATABASE_URL.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url:
      process.env.DATABASE_URL ??
      "postgresql://user:password@localhost:5432/placeholder",
  },
});

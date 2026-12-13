import { env } from "./config/env.js";
import app from "./app.js";
import { logger } from "./core/logger/logger.js";

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, "Runner service listening");
});

function shutdown(signal: NodeJS.Signals): void {
  logger.info({ signal }, "Runner shutting down");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

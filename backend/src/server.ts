import { env } from "./config/env.js";
import app from "./app.js";
import { logger } from "./core/logger/logger.js";
import { disconnectPrisma } from "./config/database.js";

const PORT = env.PORT ?? 5000;

const server = app.listen(PORT, () => {
    logger.info(`Server running on http://localhost:${PORT}`);
});

/** Graceful shutdown: stop accepting connections, disconnect Prisma, then exit. */
async function shutdown(signal: NodeJS.Signals): Promise<void> {
    logger.info({ signal }, "Shutting down");
    server.close(() => {
        void disconnectPrisma().finally(() => process.exit(0));
    });
    // Safety net: force-exit if the server fails to close in time.
    setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

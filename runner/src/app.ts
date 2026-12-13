import express from "express";
import helmet from "helmet";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFoundHandler.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { jobsRouter } from "./modules/jobs/jobs.routes.js";

const app = express();

// Security headers; deliberately NO CORS (internal runner called server-to-server only).
app.use(helmet());
app.use(requestLogger);
app.use(express.json({ limit: "1mb" }));

app.use("/", healthRouter);
app.use("/", jobsRouter);

// Unmatched route -> 404, then central error handler last.
app.use(notFoundHandler);
app.use(errorHandler);

export default app;

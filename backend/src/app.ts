// Import env FIRST so dotenv loads and validation runs before anything reads
// process.env (e.g. the logger's LOG_LEVEL).
import { env } from "./config/env.js";
import type {} from "./types/http.js";

import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";

import { requestLogger } from "./middleware/requestLogger.js";
import { EXAM_TAB_HEADER } from "./modules/attempts/enforcement.constants.js";
import { logger } from "./core/logger/logger.js";
import { apiRouter } from "./routes/index.js";
import { notFoundHandler } from "./middleware/notFoundHandler.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();

// Temporary preview diagnostic for P7: enable LOG_PROXY_HEADERS=true in a preview
// deploy to measure exact proxy hops from req.ip / forwarded headers before setting `trust proxy`.
if (process.env.LOG_PROXY_HEADERS === "true") {
  app.use((req, _res, next) => {
    logger.info(
      {
        ip: req.ip,
        ips: req.ips,
        xForwardedFor: req.headers["x-forwarded-for"],
        xVercelForwardedFor: req.headers["x-vercel-forwarded-for"],
        xRealIp: req.headers["x-real-ip"],
        forwarded: req.headers["forwarded"],
      },
      "proxy header measurement (P7)",
    );
    next();
  });
}

// Security headers.
app.use(helmet());

// Request logging (pino-http).
app.use(requestLogger);

// CORS — credentialed so the browser will send the visitor_id cookie. A concrete
// origin is required for real cross-site credentialed requests; "*" is reflected
// (origin: true) for local dev only, since "*" + credentials is rejected by browsers.
const normalizedOrigins = env.CORS_ORIGIN.split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const corsOrigin =
  env.CORS_ORIGIN.trim() === "*"
    ? true
    : normalizedOrigins.length === 1
      ? normalizedOrigins[0]
      : normalizedOrigins;
app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key", EXAM_TAB_HEADER],
  }),
);

// Body & cookie parsing (cookie-parser populates req.cookies).
// Quiz routes get a larger 2 MB limit (O2); all other routes keep the default 100 kb.
app.use("/api/quizzes", express.json({ limit: "2mb" }));
app.use("/api/attempts", express.json({ limit: "2mb" }));
app.use(express.json());
app.use(cookieParser());

// Health check.
app.get("/", (_req, res) => {
    res.json({ status: "ok" });
});

// API surface (all routes resolve req.visitor via visitorMiddleware).
app.use("/api", apiRouter);

// Unmatched route → 404, then the centralized error handler (MUST be registered last).
app.use(notFoundHandler);
app.use(errorHandler);

export default app;

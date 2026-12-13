import pino from "pino";

const isProduction = process.env.NODE_ENV === "production";
const isTest = process.env.NODE_ENV === "test";

export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  redact: {
    paths: [
      'req.headers["x-runner-secret"]',
      "req.headers.authorization",
      "req.body",
      "res.body",
      "*.code",
      "*.stdin",
      "*.expectedOutput",
      "*.tests",
    ],
    remove: true,
  },
  ...(!isProduction && !isTest
    ? {
        transport: {
          target: "pino-pretty",
          options: {
            colorize: true,
            translateTime: "SYS:standard",
            ignore: "pid,hostname",
          },
        },
      }
    : {}),
});

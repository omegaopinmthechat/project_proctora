import { Router } from "express";
import { secretAuth } from "../../middleware/secretAuth.js";
import { validateBody } from "../../middleware/validate.js";
import { createJobHandler, getJobHandler } from "./jobs.controller.js";
import { CreateRunnerJobSchema } from "./schema.js";

export const jobsRouter: Router = Router();

jobsRouter.use(secretAuth);

jobsRouter.post("/jobs", validateBody(CreateRunnerJobSchema), createJobHandler);
jobsRouter.get("/jobs/:jobId", getJobHandler);

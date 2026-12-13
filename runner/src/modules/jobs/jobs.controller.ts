import type { RequestHandler } from "express";
import { JobsService } from "./jobs.service.js";
import type { CreateRunnerJobRequest } from "./types.js";

const service = new JobsService();

export const createJobHandler: RequestHandler = (req, res) => {
  const created = service.createJob(req.body as CreateRunnerJobRequest);
  res.status(202).json({ data: created });
};

export const getJobHandler: RequestHandler = (req, res) => {
  const status = service.getJob(req.params.jobId as string);
  res.json({ data: status });
};

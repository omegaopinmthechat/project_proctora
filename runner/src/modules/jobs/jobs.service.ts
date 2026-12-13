import { JobQueueManager } from "./queue.js";
import type { CreateRunnerJobRequest, RunnerJobStatusView } from "./types.js";

export class JobsService {
  private queue = new JobQueueManager();

  createJob(input: CreateRunnerJobRequest): { jobId: string } {
    return this.queue.enqueue(input);
  }

  getJob(jobId: string): RunnerJobStatusView {
    return this.queue.getStatus(jobId);
  }
}

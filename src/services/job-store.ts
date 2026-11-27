import { randomUUID } from 'node:crypto';
import type { GenerationJob, JobStatus } from '../types.js';

const jobs = new Map<string, GenerationJob>();

export function createJob(input: Omit<GenerationJob, 'id' | 'createdAt'>): GenerationJob {
  const job: GenerationJob = {
    ...input,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
  };
  jobs.set(job.id, job);
  return job;
}

export function getJob(id: string): GenerationJob | undefined {
  return jobs.get(id);
}

export function updateJob(
  id: string,
  patch: Partial<Pick<GenerationJob, 'status' | 'resultUrl' | 'providerJobId' | 'message'>>,
): GenerationJob | undefined {
  const current = jobs.get(id);
  if (!current) return undefined;
  const updated = { ...current, ...patch };
  jobs.set(id, updated);
  return updated;
}

export function listJobs(): GenerationJob[] {
  return [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function isJobStatus(value: string): value is JobStatus {
  return ['queued', 'processing', 'completed', 'failed'].includes(value);
}

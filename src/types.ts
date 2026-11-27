export type JobStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface GenerationJob {
  id: string;
  kind: 'video' | 'image' | 'voice' | 'assembly';
  status: JobStatus;
  prompt: string;
  createdAt: string;
  resultUrl?: string;
  providerJobId?: string;
  message?: string;
}

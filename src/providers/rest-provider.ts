import { config } from '../config.js';

export interface ProviderCreateResult {
  providerJobId: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  resultUrl?: string;
  raw: unknown;
}

function joinUrl(base: string, path: string): string {
  return new URL(path.replace(/^\//, ''), base.endsWith('/') ? base : `${base}/`).toString();
}

async function requestJson(url: string, apiKey: string, body?: unknown): Promise<any> {
  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let data: any;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { rawText: text }; }
  if (!response.ok) {
    throw new Error(`Provider HTTP ${response.status}: ${JSON.stringify(data).slice(0, 800)}`);
  }
  return data;
}

/**
 * Generic adapter template only. Real providers use different request/response schemas.
 * Verify the provider's official API docs and adapt field mapping before production use.
 */
export async function createVideo(prompt: string, options: Record<string, unknown>): Promise<ProviderCreateResult> {
  const { baseUrl, apiKey, createPath } = config.video;
  if (!baseUrl || !apiKey) {
    throw new Error(
      'Video provider is not configured. Set VIDEO_API_BASE_URL and VIDEO_API_KEY, then adapt the request/response mapping in src/providers/rest-provider.ts to the provider official API.',
    );
  }
  const data = await requestJson(joinUrl(baseUrl, createPath), apiKey, { prompt, ...options });
  const providerJobId = String(data.id ?? data.job_id ?? data.task_id ?? '');
  if (!providerJobId) {
    throw new Error('Provider response did not contain id, job_id, or task_id. Adapt the response mapping.');
  }
  const statusText = String(data.status ?? 'queued').toLowerCase();
  const status = statusText === 'completed' || statusText === 'succeeded'
    ? 'completed'
    : statusText === 'processing' || statusText === 'running'
      ? 'processing'
      : 'queued';
  const resultUrl = data.url ?? data.video_url ?? data.output?.url;
  return { providerJobId, status, resultUrl: typeof resultUrl === 'string' ? resultUrl : undefined, raw: data };
}

export async function getVideoStatus(providerJobId: string): Promise<ProviderCreateResult> {
  const { baseUrl, apiKey, statusPath } = config.video;
  if (!baseUrl || !apiKey) throw new Error('Video provider is not configured.');
  const path = statusPath.replace('{id}', encodeURIComponent(providerJobId));
  const data = await requestJson(joinUrl(baseUrl, path), apiKey);
  const statusText = String(data.status ?? 'processing').toLowerCase();
  const status = statusText === 'completed' || statusText === 'succeeded'
    ? 'completed'
    : statusText === 'failed' || statusText === 'error'
      ? 'failed'
      : statusText === 'queued' || statusText === 'pending'
        ? 'queued'
        : 'processing';
  const resultUrl = data.url ?? data.video_url ?? data.output?.url;
  return {
    providerJobId,
    status,
    resultUrl: typeof resultUrl === 'string' ? resultUrl : undefined,
    raw: data,
  };
}

export async function createImage(prompt: string, options: Record<string, unknown>): Promise<unknown> {
  const { baseUrl, apiKey, createPath } = config.image;
  if (!baseUrl || !apiKey) {
    throw new Error(
      'Image provider is not configured. Set IMAGE_API_BASE_URL and IMAGE_API_KEY, then adapt the image request mapping to the provider official API.',
    );
  }
  return requestJson(joinUrl(baseUrl, createPath), apiKey, { prompt, ...options });
}

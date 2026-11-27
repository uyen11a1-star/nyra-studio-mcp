import { config } from '../config.js';
import type { JobStatus } from '../types.js';

export interface ProviderCreateResult {
  providerJobId: string;
  status: JobStatus;
  resultUrl?: string;
  error?: string;
  raw: unknown;
}

export interface ImageResult {
  urls: string[];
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

// Maps the many status words providers use onto our four states.
// Adapt this to the real provider's documented values.
function mapStatus(value: unknown, fallback: JobStatus): JobStatus {
  const text = String(value ?? '').toLowerCase();
  if (['completed', 'complete', 'succeeded', 'success', 'done'].includes(text)) return 'completed';
  if (['failed', 'failure', 'error', 'cancelled', 'canceled'].includes(text)) return 'failed';
  if (['queued', 'pending', 'waiting', 'submitted'].includes(text)) return 'queued';
  if (['processing', 'running', 'in_progress', 'generating'].includes(text)) return 'processing';
  return fallback;
}

function extractError(data: any): string | undefined {
  const err = data?.error ?? data?.error_message ?? data?.failure_reason ?? data?.message;
  if (!err) return undefined;
  if (typeof err === 'string') return err;
  if (typeof err?.message === 'string') return err.message;
  return JSON.stringify(err).slice(0, 500);
}

function extractUrl(data: any): string | undefined {
  const url = data?.url ?? data?.video_url ?? data?.output?.url ?? data?.result?.url;
  return typeof url === 'string' ? url : undefined;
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
  const status = mapStatus(data.status, 'queued');
  return {
    providerJobId,
    status,
    resultUrl: extractUrl(data),
    error: status === 'failed' ? extractError(data) : undefined,
    raw: data,
  };
}

export async function getVideoStatus(providerJobId: string): Promise<ProviderCreateResult> {
  const { baseUrl, apiKey, statusPath } = config.video;
  if (!baseUrl || !apiKey) throw new Error('Video provider is not configured.');
  const path = statusPath.replace('{id}', encodeURIComponent(providerJobId));
  const data = await requestJson(joinUrl(baseUrl, path), apiKey);
  const status = mapStatus(data.status, 'processing');
  return {
    providerJobId,
    status,
    resultUrl: extractUrl(data),
    error: status === 'failed' ? extractError(data) : undefined,
    raw: data,
  };
}

export async function createImage(prompt: string, options: Record<string, unknown>): Promise<ImageResult> {
  const { baseUrl, apiKey, createPath } = config.image;
  if (!baseUrl || !apiKey) {
    throw new Error(
      'Image provider is not configured. Set IMAGE_API_BASE_URL and IMAGE_API_KEY, then adapt the image request mapping to the provider official API.',
    );
  }
  const data = await requestJson(joinUrl(baseUrl, createPath), apiKey, { prompt, ...options });

  // Normalize the common response shapes into a flat list of URLs.
  // Adapt to the provider's official response format.
  const candidates: unknown[] = [
    data?.url,
    data?.image_url,
    data?.output?.url,
    ...(Array.isArray(data?.data) ? data.data.map((d: any) => d?.url) : []),
    ...(Array.isArray(data?.images) ? data.images.map((d: any) => (typeof d === 'string' ? d : d?.url)) : []),
    ...(Array.isArray(data?.output) ? data.output.map((d: any) => (typeof d === 'string' ? d : d?.url)) : []),
  ];
  const urls = candidates.filter((u): u is string => typeof u === 'string' && u.length > 0);
  return { urls: [...new Set(urls)], raw: data };
}

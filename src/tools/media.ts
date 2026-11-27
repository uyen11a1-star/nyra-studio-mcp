import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createJob, getJob, updateJob } from '../services/job-store.js';
import { createImage, createVideo, getVideoStatus } from '../providers/rest-provider.js';

export function registerMediaTools(server: McpServer): void {
  server.tool(
    'generate_video',
    'Submit a video generation request to the configured video provider. Returns a job ID; generation may take time.',
    {
      prompt: z.string().min(10),
      duration_seconds: z.number().int().min(3).max(180).default(10),
      aspect_ratio: z.enum(['9:16', '16:9', '1:1']).default('9:16'),
      style: z.string().default('cute 3D cartoon animation'),
      reference_image_url: z.string().url().optional(),
    },
    async ({ prompt, duration_seconds, aspect_ratio, style, reference_image_url }) => {
      const job = createJob({ kind: 'video', status: 'processing', prompt });
      try {
        const result = await createVideo(prompt, { duration_seconds, aspect_ratio, style, reference_image_url });
        const updated = updateJob(job.id, {
          providerJobId: result.providerJobId,
          status: result.status,
          resultUrl: result.resultUrl,
          message: result.error ?? 'Submitted to configured provider.',
        });
        return { content: [{ type: 'text', text: JSON.stringify(updated, null, 2) }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // Don't leave the job stuck in "processing" forever.
        updateJob(job.id, { status: 'failed', message });
        return { isError: true, content: [{ type: 'text', text: `Job ${job.id} failed: ${message}` }] };
      }
    },
  );

  server.tool(
    'check_video_status',
    'Refresh the status of a previously submitted video job.',
    { job_id: z.string().uuid() },
    async ({ job_id }) => {
      const job = getJob(job_id);
      if (!job) return { isError: true, content: [{ type: 'text', text: 'Job not found. The in-memory job store resets when the server restarts.' }] };
      if (!job.providerJobId) return { content: [{ type: 'text', text: JSON.stringify(job, null, 2) }] };
      try {
        const result = await getVideoStatus(job.providerJobId);
        const updated = updateJob(job_id, {
          status: result.status,
          resultUrl: result.resultUrl,
          ...(result.error ? { message: result.error } : {}),
        });
        return { content: [{ type: 'text', text: JSON.stringify(updated, null, 2) }] };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }] };
      }
    },
  );

  server.tool(
    'get_video_result',
    'Get the result URL and metadata for a completed video job.',
    { job_id: z.string().uuid() },
    async ({ job_id }) => {
      const job = getJob(job_id);
      if (!job) return { isError: true, content: [{ type: 'text', text: 'Job not found. The in-memory job store resets when the server restarts.' }] };
      return { content: [{ type: 'text', text: JSON.stringify(job, null, 2) }] };
    },
  );

  server.tool(
    'generate_image',
    'Submit an image generation request to the configured image provider.',
    {
      prompt: z.string().min(10),
      aspect_ratio: z.enum(['1:1', '9:16', '16:9']).default('1:1'),
      style: z.string().default('cute 3D cartoon character render'),
    },
    async ({ prompt, aspect_ratio, style }) => {
      try {
        const result = await createImage(prompt, { aspect_ratio, style });
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }] };
      }
    },
  );

  server.tool(
    'add_voice',
    'Prepare voice-over direction and dialogue text. Actual audio generation requires adding a compatible voice provider adapter.',
    {
      dialogue: z.string().min(1),
      voice_description: z.string().default('warm, playful, cute Vietnamese cartoon voice'),
      language: z.string().default('vi-VN'),
    },
    async ({ dialogue, voice_description, language }) => ({
      content: [{
        type: 'text',
        text: JSON.stringify({
          status: 'provider_required',
          dialogue,
          voice_description,
          language,
          next_step: 'Connect a voice API and implement its adapter before expecting an audio file.',
        }, null, 2),
      }],
    }),
  );

  server.tool(
    'assemble_video',
    'Return an editing plan for assembling generated clips. Actual rendering requires an FFmpeg worker or editing service.',
    {
      clip_urls: z.array(z.string().url()).min(1),
      output_aspect_ratio: z.enum(['9:16', '16:9', '1:1']).default('9:16'),
      subtitles: z.boolean().default(true),
    },
    async ({ clip_urls, output_aspect_ratio, subtitles }) => ({
      content: [{
        type: 'text',
        text: JSON.stringify({
          status: 'render_worker_required',
          clip_urls,
          output_aspect_ratio,
          subtitles,
          next_step: 'Connect an FFmpeg worker or rendering API to produce the final MP4.',
        }, null, 2),
      }],
    }),
  );
}

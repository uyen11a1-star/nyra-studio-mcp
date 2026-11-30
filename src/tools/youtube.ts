import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { getGoogleAccessToken } from '../services/google-oauth.js';

const YT = 'https://www.googleapis.com/youtube/v3';

async function googleJson(url: string, init: RequestInit = {}): Promise<any> {
  const token = await getGoogleAccessToken();
  const response = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  const data = await response.json().catch(() => ({})) as any;
  if (!response.ok) {
    const message = data?.error?.message ?? `YouTube API returned HTTP ${response.status}`;
    throw new Error(message);
  }
  return data;
}

function output(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
}

function validatePublicHttpsUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== 'https:') throw new Error('video_url must use HTTPS.');
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '::1') {
    throw new Error('Local URLs are not accepted.');
  }
  return url;
}

export function registerYouTubeTools(server: McpServer): void {
  server.tool(
    'youtube_connection_status',
    'Check whether BOBO YouTube OAuth credentials can access the connected channel.',
    {},
    async () => {
      const data = await googleJson(`${YT}/channels?part=snippet,statistics&mine=true`);
      const channel = data.items?.[0];
      if (!channel) throw new Error('No YouTube channel was returned for this Google account. Make sure the correct channel owner authorized the app.');
      return output({
        connected: true,
        channel_id: channel.id,
        channel_title: channel.snippet?.title,
        subscribers: channel.statistics?.subscriberCount,
        views: channel.statistics?.viewCount,
        video_count: channel.statistics?.videoCount,
      });
    },
  );

  server.tool(
    'youtube_channel_stats',
    'Read public/private statistics for the connected YouTube channel.',
    {},
    async () => {
      const data = await googleJson(`${YT}/channels?part=snippet,statistics&mine=true`);
      const c = data.items?.[0];
      if (!c) throw new Error('No channel found for the authorized Google account.');
      return output({
        channel_id: c.id,
        title: c.snippet?.title,
        description: c.snippet?.description,
        country: c.snippet?.country,
        subscribers: c.statistics?.subscriberCount,
        views: c.statistics?.viewCount,
        videos: c.statistics?.videoCount,
      });
    },
  );

  server.tool(
    'youtube_list_videos',
    'List recent uploads from the connected channel.',
    { max_results: z.number().int().min(1).max(50).default(10) },
    async ({ max_results }) => {
      const channel = await googleJson(`${YT}/channels?part=contentDetails&mine=true`);
      const uploads = channel.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
      if (!uploads) throw new Error('Could not find the channel uploads playlist.');
      const playlist = await googleJson(`${YT}/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(uploads)}&maxResults=${max_results}`);
      return output((playlist.items ?? []).map((item: any) => ({
        video_id: item.contentDetails?.videoId,
        title: item.snippet?.title,
        description: item.snippet?.description,
        published_at: item.snippet?.publishedAt,
        url: `https://www.youtube.com/watch?v=${item.contentDetails?.videoId}`,
      })));
    },
  );

  server.tool(
    'youtube_video_analytics',
    'Read views, likes, comments and estimated watch time for a video or channel over a date range.',
    {
      start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      video_id: z.string().optional(),
    },
    async ({ start_date, end_date, video_id }) => {
      const channel = await googleJson(`${YT}/channels?part=id&mine=true`);
      const channelId = channel.items?.[0]?.id;
      if (!channelId) throw new Error('No channel found.');
      const params = new URLSearchParams({
        ids: `channel==${channelId}`,
        startDate: start_date,
        endDate: end_date,
        metrics: 'views,likes,comments,estimatedMinutesWatched,averageViewDuration',
      });
      if (video_id) params.set('filters', `video==${video_id}`);
      const data = await googleJson(`https://youtubeanalytics.googleapis.com/v2/reports?${params}`);
      return output({ column_headers: data.columnHeaders, rows: data.rows ?? [], start_date, end_date, video_id: video_id ?? null });
    },
  );

  server.tool(
    'youtube_upload_video',
    'Upload a video from a publicly reachable HTTPS URL. This tool uploads as PRIVATE by default. Do not publish publicly without explicit user approval.',
    {
      video_url: z.string().url(),
      title: z.string().min(1).max(100),
      description: z.string().max(5000).default(''),
      tags: z.array(z.string().max(100)).max(30).default([]),
      privacy_status: z.enum(['private', 'unlisted', 'public']).default('private'),
      publish_at: z.string().datetime().optional(),
      made_for_kids: z.boolean().default(false),
    },
    async ({ video_url, title, description, tags, privacy_status, publish_at, made_for_kids }) => {
      if (privacy_status === 'public') {
        throw new Error('Safety gate: upload privately first. Public publishing must be performed only after the channel owner reviews and approves the video.');
      }
      if (publish_at && privacy_status !== 'private') {
        throw new Error('YouTube scheduled publishing requires privacy_status=private.');
      }
      const url = validatePublicHttpsUrl(video_url);
      const source = await fetch(url, { redirect: 'follow' });
      if (!source.ok) throw new Error(`Could not download video source (HTTP ${source.status}).`);
      const contentLength = Number(source.headers.get('content-length') ?? 0);
      const maxBytes = 128 * 1024 * 1024;
      if (contentLength > maxBytes) throw new Error('Video exceeds the 128 MB safety limit for this initial uploader.');
      const bytes = Buffer.from(await source.arrayBuffer());
      if (bytes.length === 0 || bytes.length > maxBytes) throw new Error('Video is empty or exceeds the 128 MB safety limit.');
      const mime = source.headers.get('content-type')?.split(';')[0] || 'video/mp4';
      if (!mime.startsWith('video/')) throw new Error('The source URL did not return a video content type.');

      const metadata: Record<string, unknown> = {
        snippet: { title, description, tags, categoryId: '24' },
        status: { privacyStatus: 'private', selfDeclaredMadeForKids: made_for_kids },
      };
      if (publish_at) (metadata.status as Record<string, unknown>).publishAt = publish_at;

      const boundary = `nyra_${Date.now()}_${Math.random().toString(16).slice(2)}`;
      const head = Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`,
      );
      const tail = Buffer.from(`\r\n--${boundary}--`);
      const body = Buffer.concat([head, bytes, tail]);
      const result = await googleJson('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status', {
        method: 'POST',
        headers: { 'content-type': `multipart/related; boundary=${boundary}`, 'content-length': String(body.length) },
        body,
      });
      return output({
        uploaded: true,
        privacy_status: result.status?.privacyStatus,
        video_id: result.id,
        title: result.snippet?.title,
        url: `https://www.youtube.com/watch?v=${result.id}`,
        next_step: 'Review the private upload in YouTube Studio. This MCP tool intentionally does not publish videos publicly.',
      });
    },
  );

  server.tool(
    'youtube_get_comments',
    'Read top-level comments on a video. Replying is not enabled in this first version.',
    { video_id: z.string().min(1), max_results: z.number().int().min(1).max(100).default(20) },
    async ({ video_id, max_results }) => {
      const data = await googleJson(`${YT}/commentThreads?part=snippet&videoId=${encodeURIComponent(video_id)}&maxResults=${max_results}&textFormat=plainText`);
      return output((data.items ?? []).map((item: any) => ({
        comment_id: item.snippet?.topLevelComment?.id,
        author: item.snippet?.topLevelComment?.snippet?.authorDisplayName,
        text: item.snippet?.topLevelComment?.snippet?.textDisplay,
        published_at: item.snippet?.topLevelComment?.snippet?.publishedAt,
      })));
    },
  );
}

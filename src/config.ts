import 'dotenv/config';

function optional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '0.0.0.0',
  // Bearer token required on /mcp. If unset the endpoint is OPEN (fine for local dev only).
  authToken: optional(process.env.MCP_AUTH_TOKEN),
  video: {
    baseUrl: optional(process.env.VIDEO_API_BASE_URL),
    apiKey: optional(process.env.VIDEO_API_KEY),
    createPath: process.env.VIDEO_CREATE_PATH ?? '/videos',
    statusPath: process.env.VIDEO_STATUS_PATH ?? '/videos/{id}',
  },
  image: {
    baseUrl: optional(process.env.IMAGE_API_BASE_URL),
    apiKey: optional(process.env.IMAGE_API_KEY),
    createPath: process.env.IMAGE_CREATE_PATH ?? '/images',
  },
};

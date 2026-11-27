import 'dotenv/config';

function optional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '0.0.0.0',
  publicBaseUrl: optional(process.env.PUBLIC_BASE_URL),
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

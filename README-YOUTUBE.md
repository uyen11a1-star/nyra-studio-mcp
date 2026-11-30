# Nyra Studio MCP 0.2 – YouTube integration patch

This patch adds Google OAuth and initial YouTube channel tools to the existing Nyra Studio MCP.

## New routes

- `GET /oauth/google/start` – starts Google OAuth consent.
- `GET /oauth/google/callback` – exchanges the authorization code and stores tokens.
- `POST /mcp` – protected MCP endpoint.

## New MCP tools

- `youtube_connection_status`
- `youtube_channel_stats`
- `youtube_list_videos`
- `youtube_video_analytics`
- `youtube_upload_video` – downloads a public HTTPS video URL (max 128 MB) and uploads it as **private**.
- `youtube_get_comments` – reads comments only.

Public publishing and comment replies are intentionally not enabled in this first version. The upload tool always uploads privately so the channel owner can review it in YouTube Studio before publishing.

## Environment variables

Set these on Render (never commit them):

- `MCP_AUTH_TOKEN` – required bearer token protecting `/mcp`.
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI` – exact URL: `https://YOUR-SERVICE.onrender.com/oauth/google/callback`
- `GOOGLE_TOKEN_STORE_PATH` – preferably on a Render persistent disk, e.g. `/var/data/google-tokens.json`.

## Google Cloud setup

1. Enable YouTube Data API v3 and YouTube Analytics API.
2. Configure OAuth consent screen as External and add the channel owner's Google account as a test user while in Testing.
3. Add these OAuth scopes:
   - `https://www.googleapis.com/auth/youtube.readonly`
   - `https://www.googleapis.com/auth/youtube.upload`
   - `https://www.googleapis.com/auth/yt-analytics.readonly`
4. Create an OAuth Client ID of type **Web application**.
5. Add the exact redirect URI above to Authorized redirect URIs.
6. Put the client ID and secret into Render environment variables.
7. Open `/oauth/google/start` while signed into the Google account that owns/manages the BOBO channel and approve access.

## Important deployment notes

- This is an initial integration patch; run `npm run typecheck` and `npm run build` before deploying.
- OAuth state is held in process memory. Complete the OAuth flow against one live instance.
- Google tokens are stored as a JSON file. Render's ordinary filesystem is ephemeral; attach a persistent disk and set `GOOGLE_TOKEN_STORE_PATH` to its mount path before relying on tokens surviving restarts/redeploys.
- Do not expose the OAuth callback URL to untrusted users; anyone who can initiate a flow and access the same browser session should not be given access to your Google account.
- Use a dedicated Google Cloud OAuth client and keep the client secret and token file private.
- YouTube Analytics data may be delayed and only includes metrics supported by the API.
- A Google OAuth app in Testing can have refresh-token lifetime limits. For longer-term use, review Google's verification and publishing requirements with a parent/guardian.

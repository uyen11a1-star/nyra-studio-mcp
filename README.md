# Nyra Studio MCP

A starter Remote MCP server for Claude, focused on cartoon character continuity, humorous storyboards, and video-production workflows.

## Current capabilities

- `create_character`: creates a reusable character profile.
- `create_story`: creates a scene-by-scene short-form storyboard.
- `generate_image`: generic REST-provider adapter scaffold.
- `generate_video`: generic REST-provider adapter scaffold.
- `check_video_status`: checks a submitted provider job.
- `get_video_result`: returns stored job metadata/result URL.
- `add_voice`: prepares voice-over direction; a vendor adapter is still required.
- `assemble_video`: prepares an editing plan; an FFmpeg/render worker is still required.

**Important:** This repository is a working MCP server scaffold, not a universal video generator. Video/image/voice APIs have different request and response formats. You must adapt `src/providers/rest-provider.ts` to the official API documentation of the provider you choose. No paid provider is included or implied.

## Requirements

- Node.js 20+
- npm

## Run locally

```bash
cp .env.example .env
npm install
npm run dev
```

Health check: `http://localhost:3000/health`  
MCP endpoint: `http://localhost:3000/mcp`

## Build

```bash
npm run typecheck
npm run build
npm start
```

## Deploy to Render

1. Push this repository to GitHub.
2. In Render, create a **Web Service** from the repository.
3. Runtime: Node.
4. Build command: `npm install && npm run build`
5. Start command: `npm start`
6. Add environment variables from `.env.example` as needed.
7. After deployment, check `/health` and configure Claude's custom connector with the public base URL plus `/mcp`.

Set `HOST=0.0.0.0`. Render supplies `PORT` automatically.

## Connect Claude

In Claude, open Settings → Connectors → Add custom connector. Use the deployed HTTPS MCP endpoint ending in `/mcp`. The exact menu labels and account availability may vary.

## Termux setup

```bash
pkg update -y
pkg install nodejs-lts git unzip -y
node -v
npm -v
unzip nyra-studio-mcp.zip
cd nyra-studio-mcp
cp .env.example .env
npm install
npm run dev
```

For a GitHub repository:

```bash
git init
git add .
git commit -m "Initial Nyra Studio MCP scaffold"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/nyra-studio-mcp.git
git push -u origin main
```

## Security

- Never commit `.env`, API keys, or access tokens.
- Use Render environment variables for secrets.
- Set `MCP_AUTH_TOKEN`: `/mcp` then requires `Authorization: Bearer <token>`. If unset, the endpoint is open (local dev only). Rate limiting is still TODO.
- The initial job store is in memory and resets on restart. Use a database for durable jobs.
- Configure CORS/auth only if your chosen MCP host requires it; do not expose provider credentials to the client.

## Next engineering milestones

1. Choose one video provider with an official API.
2. Implement its exact create/status/result schema in `rest-provider.ts`.
3. Add durable job storage (SQLite/Postgres/Redis).
4. Add a real voice provider adapter.
5. Add an FFmpeg worker for final MP4 assembly, subtitles, and audio mixing.
6. Add authentication and usage limits.

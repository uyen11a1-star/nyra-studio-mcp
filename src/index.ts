import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { config } from './config.js';
import { registerStoryTools } from './tools/story.js';
import { registerMediaTools } from './tools/media.js';
import { registerYouTubeTools } from './tools/youtube.js';
import { googleOAuthStart, googleOAuthCallback } from './services/google-oauth.js';

function createMcpServer(): McpServer {
  const server = new McpServer({ name: 'nyra-studio-mcp', version: '0.2.0' });
  registerStoryTools(server);
  registerMediaTools(server);
  registerYouTubeTools(server);
  return server;
}

const app = express();
app.use(express.json({ limit: '2mb' }));

app.get('/', (_req, res) => res.json({
  name: 'Nyra Studio MCP',
  version: '0.2.0',
  status: 'online',
  endpoint: '/mcp',
  oauth_start: '/oauth/google/start',
  oauth_callback: '/oauth/google/callback',
  transport: 'Streamable HTTP',
}));

app.get('/health', (_req, res) => res.status(200).json({ status: 'ok' }));
app.get('/oauth/google/start', googleOAuthStart);
app.get('/oauth/google/callback', (req, res) => { void googleOAuthCallback(req, res); });

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction): void {
  if (!config.authToken) {
    res.status(503).json({ error: 'MCP_AUTH_TOKEN is not configured. Refusing public MCP access.' });
    return;
  }
  const header = req.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (token && safeEqual(token, config.authToken)) return next();
  res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Unauthorized' });
}

app.post('/mcp', requireAuth, async (req, res) => {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => {
    void transport.close();
    void server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error('MCP request error:', error);
    if (!res.headersSent) res.status(500).json({ error: 'Internal MCP server error' });
  }
});

app.listen(config.port, config.host, () => {
  console.log(`Nyra Studio MCP 0.2.0 listening on ${config.host}:${config.port}`);
});

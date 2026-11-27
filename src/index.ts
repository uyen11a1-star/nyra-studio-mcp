import express from 'express';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { config } from './config.js';
import { registerStoryTools } from './tools/story.js';
import { registerMediaTools } from './tools/media.js';

function createMcpServer(): McpServer {
  const server = new McpServer({
    name: 'nyra-studio-mcp',
    version: '0.1.0',
  });
  registerStoryTools(server);
  registerMediaTools(server);
  return server;
}

const app = express();
app.use(express.json({ limit: '2mb' }));

// Basic health check for Render and manual testing.
app.get('/', (_req, res) => {
  res.json({
    name: 'Nyra Studio MCP',
    status: 'online',
    endpoint: '/mcp',
    transport: 'Streamable HTTP',
  });
});

app.get('/health', (_req, res) => res.status(200).json({ status: 'ok' }));

// Stateless HTTP transport: each request gets an isolated MCP server/transport.
// This keeps the initial deployment simple. Job persistence should be moved to a database
// before relying on jobs across restarts or multiple instances.
app.post('/mcp', async (req, res) => {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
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
  console.log(`Nyra Studio MCP listening on ${config.host}:${config.port}`);
});

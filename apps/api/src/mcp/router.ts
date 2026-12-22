import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Router, type Router as ExpressRouter } from 'express';
import { resolveUserFromAuthHeader } from '../middleware/auth.js';
import { createTwiggyMcpServer } from './server.js';

export const mcpRouter: ExpressRouter = Router();

mcpRouter.post('/', async (req, res, next) => {
  let server: ReturnType<typeof createTwiggyMcpServer> | null = null;
  let transport: StreamableHTTPServerTransport | null = null;

  try {
    const user = await resolveUserFromAuthHeader(req.headers.authorization);
    server = createTwiggyMcpServer(user);
    transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on('close', () => {
      void transport?.close();
      void server?.close();
    });

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    if (!res.headersSent) {
      next(err);
      return;
    }
    console.error('MCP stream error:', err);
  }
});

mcpRouter.get('/', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed. Use POST /mcp.' },
    id: null,
  });
});

mcpRouter.delete('/', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed in stateless mode.' },
    id: null,
  });
});

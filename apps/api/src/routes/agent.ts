import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { stepCountIs, streamText, type ModelMessage } from 'ai';
import { Router, type Response, type Router as ExpressRouter } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { AppError } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import { viewCart } from '../services/commerceService.js';
import { orderEvents, type OrderUpdateEvent } from '../services/orderSimulator.js';
import { connectMcpToolsForUser } from '../agent/mcpClient.js';
import { buildGenieSystemPrompt } from '../agent/systemPrompt.js';

const ChatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(4000),
      }),
    )
    .min(1)
    .max(60),
});

function sendSse(res: Response, event: string, data: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export const agentRouter: ExpressRouter = Router();

agentRouter.post('/agent/chat', requireAuth, async (req, res, next) => {
  const user = req.user!;
  const authHeader = req.headers.authorization ?? '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!config.geminiApiKey) {
    next(new AppError(503, 'GEMINI_NOT_CONFIGURED', 'GOOGLE_GENERATIVE_AI_API_KEY is not set.'));
    return;
  }

  let parsed;
  try {
    parsed = ChatRequestSchema.parse(req.body);
  } catch (err) {
    next(err);
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const abortController = new AbortController();
  res.on('close', () => {
    abortController.abort();
  });

  let mcp: Awaited<ReturnType<typeof connectMcpToolsForUser>> | null = null;
  const callTimestamps = new Map<string, number>();
  let toolCallCount = 0;

  try {
    mcp = await connectMcpToolsForUser(bearerToken);
    const google = createGoogleGenerativeAI({ apiKey: config.geminiApiKey });

    const result = streamText({
      model: google(config.geminiModel),
      system: buildGenieSystemPrompt(user),
      messages: parsed.messages as ModelMessage[],
      tools: mcp.tools,
      stopWhen: stepCountIs(10),
      abortSignal: abortController.signal,
    });

    for await (const part of result.fullStream) {
      if (abortController.signal.aborted) break;

      if (part.type === 'text-delta') {
        sendSse(res, 'text_delta', { delta: part.text });
      } else if (part.type === 'tool-call') {
        toolCallCount += 1;
        callTimestamps.set(part.toolCallId, Date.now());
        sendSse(res, 'tool_call', {
          id: part.toolCallId,
          name: part.toolName,
          args: part.input,
        });
      } else if (part.type === 'tool-result') {
        const start = callTimestamps.get(part.toolCallId) ?? Date.now();
        const durationMs = Date.now() - start;
        const output = part.output as { error?: unknown } | undefined;
        const isError = Boolean(output && typeof output === 'object' && 'error' in output);

        sendSse(res, 'tool_result', {
          id: part.toolCallId,
          name: part.toolName,
          result: part.output,
          isError,
          durationMs,
        });

        if (part.toolName === 'add_to_cart' || part.toolName === 'place_order') {
          const cart = await viewCart(user.id);
          sendSse(res, 'cart_updated', { cart });
        }
      } else if (part.type === 'error') {
        sendSse(res, 'error', {
          message: part.error instanceof Error ? part.error.message : 'Agent stream error',
        });
      }
    }

    const rawUsage = await result.totalUsage.catch(() => null);
    const usage = rawUsage
      ? {
          promptTokens: rawUsage.inputTokens ?? 0,
          completionTokens: rawUsage.outputTokens ?? 0,
          totalTokens: rawUsage.totalTokens ?? 0,
        }
      : null;
    sendSse(res, 'done', { usage, toolCalls: toolCallCount });
  } catch (err) {
    if (!abortController.signal.aborted) {
      sendSse(res, 'error', {
        message: err instanceof Error ? err.message : 'Agent failed',
      });
    }
  } finally {
    await mcp?.close();
    if (!res.writableEnded) res.end();
  }
});

agentRouter.get('/events/orders', requireAuth, (req, res) => {
  const userId = req.user!.id;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const onUpdate = (evt: OrderUpdateEvent) => {
    if (evt.userId === userId) {
      sendSse(res, 'order_updated', { order: evt.order });
    }
  };

  orderEvents.on('update', onUpdate);
  const heartbeat = setInterval(() => {
    if (!res.writableEnded) res.write(': ping\n\n');
  }, 20_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    orderEvents.off('update', onUpdate);
    if (!res.writableEnded) res.end();
  });
});

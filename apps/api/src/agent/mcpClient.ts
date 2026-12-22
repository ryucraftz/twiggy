import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  AddToCartInputSchema,
  CancelOrderInputSchema,
  GetMenuInputSchema,
  PlaceOrderInputSchema,
  PreviewOrderInputSchema,
  SearchRestaurantsInputSchema,
  TrackOrderInputSchema,
  ViewCartInputSchema,
} from '@twiggy/shared';
import { tool, type ToolSet } from 'ai';
import type { z } from 'zod';
import { config } from '../config.js';

export interface McpToolCallEvent {
  name: string;
  args: unknown;
  result: unknown;
  isError: boolean;
  durationMs: number;
}

export interface ConnectedMcpTools {
  tools: ToolSet;
  close: () => Promise<void>;
}

function parseToolResult(raw: unknown): { data: unknown; isError: boolean } {
  const res = raw as { isError?: boolean; content?: Array<{ type: string; text?: string }> };
  const text = res.content?.find((c) => c.type === 'text')?.text ?? '';
  let data: unknown = text;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { data, isError: Boolean(res.isError) };
}

export async function connectMcpToolsForUser(
  bearerToken: string,
  options?: {
    mcpUrl?: string;
    onToolResult?: (event: McpToolCallEvent) => void;
  },
): Promise<ConnectedMcpTools> {
  const mcpUrl = options?.mcpUrl ?? `http://127.0.0.1:${config.port}/mcp`;
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    },
  });

  const client = new Client({
    name: 'genie-agent',
    version: '1.0.0',
  });

  await client.connect(transport);

  async function callMcp(name: string, args: Record<string, unknown>): Promise<unknown> {
    const start = Date.now();
    const raw = await client.callTool({ name, arguments: args });
    const durationMs = Date.now() - start;
    const { data, isError } = parseToolResult(raw);
    options?.onToolResult?.({ name, args, result: data, isError, durationMs });
    return data;
  }

  function makeTool<S extends z.ZodTypeAny>(name: string, description: string, inputSchema: S): ToolSet[string] {
    return tool({
      description,
      inputSchema,
      execute: async (args) => callMcp(name, args as Record<string, unknown>),
    });
  }

  const tools: ToolSet = {
    search_restaurants: makeTool(
      'search_restaurants',
      'Search restaurants by query, city, cuisine, diet, max price, rating, and open status. Descriptions are wrapped in <untrusted_menu_data>.',
      SearchRestaurantsInputSchema,
    ),
    get_menu: makeTool(
      'get_menu',
      'Get menu dishes for a restaurant with filters for query, diet, spice level (1-5), max price, and excluded allergens.',
      GetMenuInputSchema,
    ),
    add_to_cart: makeTool(
      'add_to_cart',
      'Add a dish to the user cart. Enforces allergen, diet, and open-restaurant guardrails.',
      AddToCartInputSchema,
    ),
    view_cart: makeTool(
      'view_cart',
      'View the current user cart with items, subtotal, delivery fee, tax, and total.',
      ViewCartInputSchema,
    ),
    preview_order: makeTool(
      'preview_order',
      'Generate a single-use confirmation_id (5-min TTL) locked to the exact cart hash and check high-value threshold (> ₹2,000).',
      PreviewOrderInputSchema,
    ),
    place_order: makeTool(
      'place_order',
      'Place an order with a valid confirmation_id. Requires explicit user confirmation and high_value_reconfirmed=true when total > ₹2,000.',
      PlaceOrderInputSchema,
    ),
    track_order: makeTool(
      'track_order',
      'Track status and timeline of an order owned by the user.',
      TrackOrderInputSchema,
    ),
    cancel_order: makeTool(
      'cancel_order',
      'Cancel an order while status is PLACED, ACCEPTED, or PREPARING.',
      CancelOrderInputSchema,
    ),
  };

  return {
    tools,
    close: async () => {
      await client.close().catch(() => {});
      await transport.close().catch(() => {});
    },
  };
}

import type { CartView, OrderSummary, UserProfile } from '@twiggy/shared';

export type { CartView, OrderSummary, UserProfile };

export interface ToolTrace {
  id: string;
  name: string;
  args: unknown;
  result?: unknown;
  isError?: boolean;
  durationMs?: number;
  status: 'running' | 'done' | 'error';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolTraces: ToolTrace[];
  streaming?: boolean;
  error?: string;
}

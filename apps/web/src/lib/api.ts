import type {
  AuthLoginInput,
  AuthRegisterInput,
  CartView,
  EvalTokenRequest,
  OrderSummary,
  UserProfile,
} from '@twiggy/shared';

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  token: string | null,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};

  if (!res.ok) {
    const err = data.error as { code?: string; message?: string } | undefined;
    throw new ApiClientError(res.status, err?.code ?? 'REQUEST_FAILED', err?.message ?? res.statusText);
  }
  return data as T;
}

export interface SseEvent {
  event: string;
  data: unknown;
}

export async function streamSse(
  path: string,
  token: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    signal?: AbortSignal;
    onEvent: (evt: SseEvent) => void;
  },
): Promise<void> {
  const res = await fetch(`${BASE}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '');
    let message = res.statusText;
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } };
      if (parsed.error?.message) message = parsed.error.message;
    } catch {
      if (text) message = text;
    }
    throw new ApiClientError(res.status, 'SSE_ERROR', message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sep = buffer.indexOf('\n\n');
    while (sep !== -1) {
      const rawBlock = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      sep = buffer.indexOf('\n\n');

      if (!rawBlock.trim() || rawBlock.startsWith(':')) continue;

      let event = 'message';
      const dataLines: string[] = [];
      for (const line of rawBlock.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
      }
      if (dataLines.length === 0) continue;

      const joined = dataLines.join('\n');
      try {
        options.onEvent({ event, data: JSON.parse(joined) });
      } catch {
        options.onEvent({ event, data: joined });
      }
    }
  }
}

export const api = {
  login: (input: AuthLoginInput) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', null, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  register: (input: AuthRegisterInput) =>
    request<{ token: string; user: UserProfile }>('/api/auth/register', null, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  evalToken: (input: EvalTokenRequest) =>
    request<{ token: string; userId: string }>('/api/eval/token', null, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  me: (token: string) => request<{ user: UserProfile }>('/api/auth/me', token),
  getCart: (token: string) => request<CartView>('/api/cart', token),
  updateCartItem: (token: string, dishId: string, quantity: number) =>
    request<{ cart: CartView }>(`/api/cart/items/${encodeURIComponent(dishId)}`, token, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),
  clearCart: (token: string) =>
    request<{ cart: CartView }>('/api/cart', token, { method: 'DELETE' }),
  listOrders: (token: string) => request<{ orders: OrderSummary[] }>('/api/orders', token),
  cancelOrder: (token: string, orderId: string, reason = 'Cancelled from live tracker') =>
    request<{ order: OrderSummary; message: string }>(
      `/api/orders/${encodeURIComponent(orderId)}/cancel`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      },
    ),
};

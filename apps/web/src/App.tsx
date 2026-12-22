import { LogOut, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthView } from './components/AuthView';
import { CartOrderPanel } from './components/CartOrderPanel';
import { ChatPane } from './components/ChatPane';
import { api, streamSse } from './lib/api';
import type { CartView, ChatMessage, OrderSummary, UserProfile } from './types';

const TOKEN_KEY = 'twiggy_token';

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState<boolean>(Boolean(localStorage.getItem(TOKEN_KEY)));
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  const refreshState = useCallback(async (activeToken: string) => {
    const [cartData, orderData] = await Promise.all([
      api.getCart(activeToken),
      api.listOrders(activeToken),
    ]);
    setCart(cartData);
    setOrders(orderData.orders);
  }, []);

  useEffect(() => {
    if (!token) {
      setBooting(false);
      return;
    }

    let cancelled = false;
    api
      .me(token)
      .then(async ({ user: loaded }) => {
        if (cancelled) return;
        setUser(loaded);
        await refreshState(token);
      })
      .catch(() => {
        if (cancelled) return;
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
        setUser(null);
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, refreshState]);

  useEffect(() => {
    if (!token || !user) return;
    const ctrl = new AbortController();

    void streamSse('/api/events/orders', token, {
      signal: ctrl.signal,
      onEvent: ({ event, data }) => {
        if (event !== 'order_updated') return;
        const payload = data as { order?: OrderSummary };
        if (!payload.order) return;
        const updated = payload.order;
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === updated.id);
          return exists
            ? prev.map((o) => (o.id === updated.id ? updated : o))
            : [updated, ...prev];
        });
      },
    }).catch(() => {});

    return () => ctrl.abort();
  }, [token, user]);

  function handleAuthenticated(newToken: string, newUser: UserProfile) {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
    setMessages([]);
    void refreshState(newToken);
  }

  function handleSignOut() {
    abortRef.current?.abort();
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setMessages([]);
  }

  async function handleSend(text: string) {
    if (!token || streaming) return;

    const userMsg: ChatMessage = { id: makeId(), role: 'user', content: text, toolTraces: [] };
    const assistantId = makeId();
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      toolTraces: [],
      streaming: true,
    };

    const history = [...messages, userMsg].map((m) => ({
      role: m.role,
      content: m.content || ' ',
    }));

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setStreaming(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      await streamSse('/api/agent/chat', token, {
        method: 'POST',
        body: { messages: history },
        signal: ctrl.signal,
        onEvent: ({ event, data }) => {
          if (event === 'text_delta') {
            const delta = (data as { delta?: string }).delta ?? '';
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m)),
            );
          } else if (event === 'tool_call') {
            const payload = data as { id: string; name: string; args: unknown };
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      toolTraces: [
                        ...m.toolTraces,
                        { id: payload.id, name: payload.name, args: payload.args, status: 'running' },
                      ],
                    }
                  : m,
              ),
            );
          } else if (event === 'tool_result') {
            const payload = data as {
              id: string;
              name: string;
              result: unknown;
              isError: boolean;
              durationMs: number;
            };
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      toolTraces: m.toolTraces.map((t) =>
                        t.id === payload.id
                          ? {
                              ...t,
                              result: payload.result,
                              isError: payload.isError,
                              durationMs: payload.durationMs,
                              status: payload.isError ? 'error' : 'done',
                            }
                          : t,
                      ),
                    }
                  : m,
              ),
            );
            if (payload.name === 'place_order' || payload.name === 'cancel_order') {
              void api.listOrders(token).then((d) => setOrders(d.orders)).catch(() => {});
            }
          } else if (event === 'cart_updated') {
            const nextCart = (data as { cart?: CartView }).cart;
            if (nextCart) setCart(nextCart);
          } else if (event === 'error') {
            const msg = (data as { message?: string }).message ?? 'Agent error';
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, error: msg } : m)),
            );
          }
        },
      });
    } catch (err) {
      if (!ctrl.signal.aborted) {
        const msg = err instanceof Error ? err.message : 'Stream failed';
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, error: msg } : m)),
        );
      }
    } finally {
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, streaming: false } : m)),
      );
      setStreaming(false);
      abortRef.current = null;
      void refreshState(token).catch(() => {});
    }
  }

  async function handleUpdateQty(dishId: string, quantity: number) {
    if (!token) return;
    const { cart: next } = await api.updateCartItem(token, dishId, quantity);
    setCart(next);
  }

  async function handleClearCart() {
    if (!token) return;
    const { cart: next } = await api.clearCart(token);
    setCart(next);
  }

  async function handleCancelOrder(orderId: string) {
    if (!token) return;
    const { order } = await api.cancelOrder(token, orderId);
    setOrders((prev) => prev.map((o) => (o.id === order.id ? order : o)));
  }

  if (booting) {
    return (
      <div className="flex h-full items-center justify-center bg-[#0A0A0B] font-mono text-[12px] text-[#A1A1AA]">
        loading session...
      </div>
    );
  }

  if (!token || !user) {
    return <AuthView onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="flex h-full flex-col bg-[#0A0A0B]">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#0A0A0B] px-5">
        <div className="flex items-center gap-2.5">
          <Sparkles className="h-4 w-4 text-[#F59E0B]" />
          <span className="text-[13px] font-semibold tracking-tight text-[#F4F4F5]">
            Twiggy + Genie
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] text-[#A1A1AA]">
          <span className="rounded border border-white/[0.08] bg-[#121215] px-2 py-0.5">
            {user.city}
          </span>
          <span className="rounded border border-white/[0.08] bg-[#121215] px-2 py-0.5">
            {user.diet}
          </span>
          {user.allergens.length > 0 ? (
            <span className="rounded border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-2 py-0.5 text-[#F59E0B]">
              no {user.allergens.join(', ')}
            </span>
          ) : null}
          <span className="rounded border border-white/[0.08] bg-[#121215] px-2 py-0.5">
            ₹{user.budget}
          </span>
          <button
            type="button"
            onClick={handleSignOut}
            className="ml-2 rounded-md p-1.5 text-[#A1A1AA] transition-colors hover:bg-white/[0.05] hover:text-[#F4F4F5]"
            aria-label="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1">
        <ChatPane
          user={user}
          messages={messages}
          streaming={streaming}
          onSend={(t) => void handleSend(t)}
          onStop={() => abortRef.current?.abort()}
        />
        <CartOrderPanel
          cart={cart}
          orders={orders}
          onUpdateQty={(d, q) => void handleUpdateQty(d, q)}
          onClearCart={() => void handleClearCart()}
          onRequestPreview={() => void handleSend('Preview my order')}
          onCancelOrder={(id) => void handleCancelOrder(id)}
        />
      </main>
    </div>
  );
}

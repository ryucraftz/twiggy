import { ArrowUp, Square } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { ChatMessage, UserProfile } from '../types';
import { ToolTracePill } from './ToolTracePill';

interface Props {
  user: UserProfile;
  messages: ChatMessage[];
  streaming: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}

const SUGGESTIONS = [
  'Order something spicy under ₹350 arriving fast',
  'Show me the top-rated restaurant menu nearby',
  'Something nice for dinner',
];

function renderInline(line: string) {
  const parts = line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded border border-white/[0.08] bg-[#18181C] px-1.5 py-0.5 font-mono text-[12px] text-[#F4F4F5]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#F4F4F5]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function MessageText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-[14px] leading-relaxed text-[#E4E4E7]">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;
        if (/^[-*]\s+/.test(line)) {
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[#A1A1AA]" />
              <span>{renderInline(line.replace(/^[-*]\s+/, ''))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

export function ChatPane({ user, messages, streaming, onSend, onStop }: Props) {
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function submit() {
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    setInput('');
    onSend(trimmed);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    submit();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-[#0A0A0B]">
      <div className="flex-1 overflow-y-auto px-6 py-8">
        <div className="mx-auto max-w-[720px] space-y-6">
          {messages.length === 0 ? (
            <div className="flex min-h-[56vh] flex-col items-center justify-center text-center">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#A1A1AA]">
                {user.city} · {user.diet}
                {user.allergens.length > 0 ? ` · no ${user.allergens.join(', ')}` : ''}
              </p>
              <h2 className="mt-3 text-[26px] font-medium tracking-tight text-[#F4F4F5]">
                What would you like to eat?
              </h2>
              <p className="mt-2 max-w-[420px] text-[13px] text-[#A1A1AA]">
                Every item is verified against your diet, allergen profile, restaurant hours, and order confirmation lock.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onSend(s)}
                    className="rounded-full border border-white/[0.08] bg-[#121215] px-3.5 py-1.5 text-[12px] text-[#D4D4D8] transition-colors duration-150 ease-out hover:border-[#F59E0B]/40 hover:text-[#F4F4F5]"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-[82%] rounded-2xl border border-white/[0.08] bg-[#18181C] px-4 py-2.5 text-[14px] leading-relaxed text-[#F4F4F5]">
                    {msg.content}
                  </div>
                ) : (
                  <div className="w-full space-y-2.5">
                    {msg.toolTraces.length > 0 ? (
                      <div className="space-y-1.5">
                        {msg.toolTraces.map((trace) => (
                          <ToolTracePill key={trace.id} trace={trace} />
                        ))}
                      </div>
                    ) : null}

                    {msg.content ? (
                      <MessageText text={msg.content} />
                    ) : msg.streaming ? (
                      <div className="flex items-center gap-1.5 py-1 font-mono text-[11px] text-[#A1A1AA]">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#F59E0B]" />
                        <span>thinking</span>
                      </div>
                    ) : null}

                    {msg.error ? (
                      <p className="rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2 text-[12px] text-[#F59E0B]">
                        {msg.error}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="border-t border-white/[0.08] bg-[#0A0A0B] px-6 py-4">
        <form onSubmit={handleSubmit} className="mx-auto flex max-w-[720px] items-end gap-2">
          <div className="flex-1 rounded-xl border border-white/[0.08] bg-[#121215] px-3.5 py-2.5 transition-colors duration-150 focus-within:border-white/[0.18]">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask Genie to search, swap dishes, or preview your order..."
              className="max-h-32 w-full resize-none bg-transparent text-[14px] text-[#F4F4F5] placeholder-[#A1A1AA]/60 outline-none"
            />
          </div>

          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.12] bg-[#121215] text-[#F4F4F5] transition-colors duration-150 hover:border-[#F59E0B]/50"
              aria-label="Stop streaming"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B] text-[#0A0A0B] transition-opacity duration-150 ease-out hover:opacity-90 disabled:opacity-30"
              aria-label="Send message"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          )}
        </form>
      </div>
    </section>
  );
}

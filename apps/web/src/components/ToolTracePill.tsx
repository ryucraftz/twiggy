import { Check, ChevronDown, ChevronRight, Loader2, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import type { ToolTrace } from '../types';

interface Props {
  trace: ToolTrace;
}

export function ToolTracePill({ trace }: Props) {
  const [open, setOpen] = useState(false);

  const dot =
    trace.status === 'running' ? (
      <Loader2 className="h-3 w-3 animate-spin text-[#F59E0B]" />
    ) : trace.status === 'error' || trace.isError ? (
      <ShieldAlert className="h-3 w-3 text-[#F59E0B]" />
    ) : (
      <Check className="h-3 w-3 text-[#A1A1AA]" />
    );

  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#121215] transition-colors duration-150 ease-out hover:border-white/[0.14]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left font-mono text-[11px] text-[#A1A1AA]"
      >
        {dot}
        <span className="font-medium text-[#F4F4F5]">{trace.name}</span>
        {trace.isError ? (
          <span className="rounded border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-1.5 py-0.5 text-[10px] text-[#F59E0B]">
            blocked
          </span>
        ) : null}
        <span className="ml-auto flex items-center gap-2 text-[10px] text-[#A1A1AA]/80">
          {trace.durationMs !== undefined ? <span>{trace.durationMs}ms</span> : <span>running</span>}
          {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        </span>
      </button>

      {open ? (
        <div className="space-y-2 border-t border-white/[0.08] px-2.5 py-2 font-mono text-[11px]">
          <div>
            <div className="mb-1 text-[10px] uppercase tracking-wider text-[#A1A1AA]/70">Input</div>
            <pre className="max-h-40 overflow-auto rounded bg-[#0A0A0B] p-2 text-[#D4D4D8]">
              {JSON.stringify(trace.args, null, 2)}
            </pre>
          </div>
          {trace.result !== undefined ? (
            <div>
              <div className="mb-1 text-[10px] uppercase tracking-wider text-[#A1A1AA]/70">Output</div>
              <pre className="max-h-56 overflow-auto rounded bg-[#0A0A0B] p-2 text-[#D4D4D8]">
                {JSON.stringify(trace.result, null, 2)}
              </pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

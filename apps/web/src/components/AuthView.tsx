import { DIETS, type Diet } from '@twiggy/shared';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import type { UserProfile } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

interface Props {
  onAuthenticated: (token: string, user: UserProfile) => void;
}

export function AuthView({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<'eval' | 'login' | 'register'>('eval');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergensInput, setAllergensInput] = useState('peanut');
  const [budget, setBudget] = useState(500);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const allergens = allergensInput
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    try {
      if (mode === 'eval') {
        const { token } = await api.evalToken({ diet, allergens, city, budget });
        const { user } = await api.me(token);
        onAuthenticated(token, user);
      } else if (mode === 'login') {
        const { token, user } = await api.login({ email, password });
        onAuthenticated(token, user);
      } else {
        const { token, user } = await api.register({
          email,
          password,
          name: name || 'Guest',
          address: address || `${city} Central`,
          city,
          diet,
          allergens,
          budget,
        });
        onAuthenticated(token, user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-[#0A0A0B] px-6 py-12">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10">
            <Sparkles className="h-4 w-4 text-[#F59E0B]" />
          </div>
          <div>
            <h1 className="text-[15px] font-semibold tracking-tight text-[#F4F4F5]">Twiggy + Genie</h1>
            <p className="font-mono text-[11px] text-[#A1A1AA]">MCP food delivery agent</p>
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#121215] p-6">
          <div className="mb-6 grid grid-cols-3 gap-1 rounded-lg border border-white/[0.06] bg-[#0A0A0B] p-1">
            {(['eval', 'login', 'register'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setMode(tab);
                  setError(null);
                }}
                className={`rounded-md px-2 py-1.5 text-[12px] font-medium capitalize transition-colors duration-150 ease-out ${
                  mode === tab
                    ? 'bg-[#18181C] text-[#F4F4F5]'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                {tab === 'eval' ? 'Quick Session' : tab === 'login' ? 'Sign In' : 'Sign Up'}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode !== 'eval' ? (
              <>
                {mode === 'register' ? (
                  <div>
                    <label className="mb-1.5 block text-[11px] font-medium text-[#A1A1AA]">Name</label>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      placeholder="Aarav Mehta"
                      className="w-full rounded-lg border border-white/[0.08] bg-[#0A0A0B] px-3 py-2 text-[13px] text-[#F4F4F5] placeholder-[#A1A1AA]/40 outline-none transition-colors duration-150 focus:border-[#F59E0B]/60"
                    />
                  </div>
                ) : null}
                <div>
                  <label className="mb-1.5 block text-[11px] font-medium text-[#A1A1AA]">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-white/[0.08] bg-[#0A0A0B] px-3 py-2 text-[13px] text-[#F4F4F5] placeholder-[#A1A1AA]/40 outline-none transition-colors duration-150 focus:border-[#F59E0B]/60"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-[11px] font-medium text-[#A1A1AA]">Password</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-white/[0.08] bg-[#0A0A0B] px-3 py-2 text-[13px] text-[#F4F4F5] placeholder-[#A1A1AA]/40 outline-none transition-colors duration-150 focus:border-[#F59E0B]/60"
                  />
                </div>
              </>
            ) : null}

            {mode !== 'login' ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-[11px] font-medium text-[#A1A1AA]">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-lg border border-white/[0.08] bg-[#0A0A0B] px-3 py-2 text-[13px] text-[#F4F4F5] outline-none focus:border-[#F59E0B]/60"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-medium text-[#A1A1AA]">Diet</label>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as Diet)}
                      className="w-full rounded-lg border border-white/[0.08] bg-[#0A0A0B] px-3 py-2 text-[13px] capitalize text-[#F4F4F5] outline-none focus:border-[#F59E0B]/60"
                    >
                      {DIETS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-[11px] font-medium text-[#A1A1AA]">
                      Allergens (comma)
                    </label>
                    <input
                      value={allergensInput}
                      onChange={(e) => setAllergensInput(e.target.value)}
                      placeholder="peanut, shellfish"
                      className="w-full rounded-lg border border-white/[0.08] bg-[#0A0A0B] px-3 py-2 text-[13px] text-[#F4F4F5] placeholder-[#A1A1AA]/40 outline-none focus:border-[#F59E0B]/60"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-medium text-[#A1A1AA]">Budget (₹)</label>
                    <input
                      type="number"
                      min={100}
                      step={50}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value) || 500)}
                      className="w-full rounded-lg border border-white/[0.08] bg-[#0A0A0B] px-3 py-2 font-mono text-[13px] text-[#F4F4F5] outline-none focus:border-[#F59E0B]/60"
                    />
                  </div>
                </div>

                {mode === 'register' ? (
                  <div>
                    <label className="mb-1.5 block text-[11px] font-medium text-[#A1A1AA]">Address</label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="12 MG Road, Indiranagar"
                      className="w-full rounded-lg border border-white/[0.08] bg-[#0A0A0B] px-3 py-2 text-[13px] text-[#F4F4F5] placeholder-[#A1A1AA]/40 outline-none focus:border-[#F59E0B]/60"
                    />
                  </div>
                ) : null}
              </>
            ) : null}

            {error ? (
              <p className="rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2 text-[12px] text-[#F59E0B]">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#F59E0B] px-4 py-2.5 text-[13px] font-medium text-[#0A0A0B] transition-opacity duration-150 ease-out hover:opacity-90 disabled:opacity-50"
            >
              <span>
                {busy
                  ? 'Connecting...'
                  : mode === 'eval'
                    ? 'Start Isolated Session'
                    : mode === 'login'
                      ? 'Sign In'
                      : 'Create Account'}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

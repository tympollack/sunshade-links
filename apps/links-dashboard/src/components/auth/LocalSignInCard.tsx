'use client';

import React, { useState } from 'react';
import Link from 'next/link';

interface LocalSignInCardProps {
  nextPath: string;
  canonicalOriginUrl: string;
}

export function LocalSignInCard({ nextPath, canonicalOriginUrl }: LocalSignInCardProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePasswordSignIn = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setMagicLinkSent(false);
    try {
      const { supabase } = await import('@digitalcanopy/supabase');
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }
      window.location.replace(nextPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMagicLink = async () => {
    if (!email.trim()) {
      setError('Enter your email address first to receive a sign-in link.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setMagicLinkSent(false);
    try {
      const { supabase } = await import('@digitalcanopy/supabase');
      const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo },
      });
      if (otpError) {
        setError(otpError.message);
        return;
      }
      setMagicLinkSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send sign-in link');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-57px)] max-w-md flex-col justify-center px-4 py-12">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-xl">
        <p className="text-xs font-mono uppercase tracking-wider text-amber-400">SunShade Links</p>
        <h1 className="mt-2 text-2xl font-bold text-white">Sign in to manage links</h1>
        <p className="mt-2 text-xs leading-5 text-slate-400">
          This preview origin cannot share the <span className="font-mono text-slate-300">.sunshade.icu</span> SSO cookie.
          Sign in directly here or continue on the primary SunShade Links domain.
        </p>

        {error && (
          <div role="alert" className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        {magicLinkSent && (
          <div role="status" className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
            Check your inbox for your one-time sign-in link. Opening it in this browser will complete sign-in on this origin.
          </div>
        )}

        <form onSubmit={handlePasswordSignIn} className="mt-5 space-y-4">
          <div>
            <label htmlFor="signin-email" className="mb-1 block text-xs font-mono text-slate-300">
              Email
            </label>
            <input
              id="signin-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@sunshade.icu"
              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="signin-password" className="mb-1 block text-xs font-mono text-slate-300">
              Password
            </label>
            <input
              id="signin-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="mt-3 flex flex-col gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={handleMagicLink}
            className="w-full rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-amber-500/50 disabled:opacity-50"
          >
            Send one-time email sign-in link
          </button>
          <a
            href={canonicalOriginUrl}
            className="w-full rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2 text-center text-xs font-mono text-slate-300 hover:border-slate-600"
          >
            Use SunShade Hub SSO on {new URL(canonicalOriginUrl).hostname} →
          </a>
          <Link href="/" className="mt-1 inline-flex min-h-8 items-center justify-center text-center text-xs text-slate-300 hover:text-slate-100">
            ← Back to home
          </Link>
        </div>
      </div>
    </main>
  );
}

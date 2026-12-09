'use client';

export const runtime = 'edge';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { sanitizeNextPath } from '../../../lib/nextPath';

export default function AuthCallbackPage() {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [nextPath, setNextPath] = useState('/links');

  useEffect(() => {
    let active = true;

    async function completeCallback() {
      const searchParams = new URLSearchParams(window.location.search);
      const hashString = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
      const hashParams = new URLSearchParams(hashString);

      const safeNext = sanitizeNextPath(hashParams.get('next') || searchParams.get('next'));
      if (active) setNextPath(safeNext);

      const oauthError =
        searchParams.get('error_description') ||
        searchParams.get('error') ||
        hashParams.get('error_description') ||
        hashParams.get('error');

      if (oauthError) {
        if (active) setErrorMessage(oauthError);
        return;
      }

      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');
      const code = searchParams.get('code');

      try {
        const { supabase } = await import('@digitalcanopy/supabase');

        if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) {
            if (active) setErrorMessage(error.message);
            return;
          }
          window.location.replace(safeNext);
          return;
        }

        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            if (active) setErrorMessage(error.message);
            return;
          }
          window.location.replace(safeNext);
          return;
        }

        if (active) {
          setErrorMessage('The sign-in callback did not include a valid authorization code or session.');
        }
      } catch (err) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to complete sign-in callback.');
        }
      }
    }

    void completeCallback();
    return () => {
      active = false;
    };
  }, []);

  if (errorMessage) {
    return (
      <main className="mx-auto flex min-h-[calc(100dvh-57px)] max-w-md flex-col justify-center px-4 py-12">
        <div role="alert" className="rounded-2xl border border-rose-500/30 bg-slate-900/75 p-6 text-center shadow-xl">
          <p className="text-xs font-mono uppercase tracking-wider text-rose-400">Authentication failed</p>
          <h1 className="mt-2 text-xl font-bold text-white">Could not complete sign-in</h1>
          <p className="mt-3 text-sm leading-6 text-slate-300">{errorMessage}</p>
          <div className="mt-6 flex flex-col gap-2">
            <Link
              href={`/login?next=${encodeURIComponent(nextPath)}`}
              className="rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400"
            >
              Return to sign in
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500"
            >
              Go home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-57px)] max-w-md flex-col items-center justify-center px-4 py-12 text-center">
      <p className="text-xs font-mono uppercase tracking-wider text-amber-400">SunShade Links</p>
      <h1 className="mt-2 text-lg font-semibold text-white">Completing sign-in…</h1>
      <p className="mt-2 text-xs text-slate-400">Verifying your session on this origin.</p>
    </main>
  );
}

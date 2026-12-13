'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { clearLinkRowsCache } from '@/lib/linkRowsCache';
type BrowserSupabaseClient = typeof import('@digitalcanopy/supabase').supabase;

let browserSupabase: BrowserSupabaseClient | null = null;

async function getBrowserSupabase(): Promise<BrowserSupabaseClient> {
  if (!browserSupabase) {
    browserSupabase = (await import('@digitalcanopy/supabase')).supabase;
  }
  return browserSupabase;
}

export type AuthFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

interface AuthContextValue {
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
  authFetch: AuthFetch;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    let cleanup: (() => void) | undefined;

    getBrowserSupabase().then((supabase) => {
      supabase.auth.getSession().then(({ data }) => {
        if (!mounted) return;
        setSession(data.session ?? null);
        setLoading(false);
      });
      const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        setSession(nextSession);
        setLoading(false);
      });
      cleanup = () => listener.subscription.unsubscribe();
      if (!mounted) cleanup();
    });

    return () => {
      mounted = false;
      cleanup?.();
    };
  }, []);

  const signOut = useCallback(async () => {
    await (await getBrowserSupabase()).auth.signOut();
    clearLinkRowsCache();
    setSession(null);
  }, []);

  const authFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const { data } = await (await getBrowserSupabase()).auth.getSession();
      const token = data.session?.access_token;
      const headers = new Headers(init.headers || {});
      if (token) headers.set('Authorization', `Bearer ${token}`);
      return fetch(input, { ...init, headers });
    },
    []
  );

  const value = useMemo(
    () => ({ session, loading, signOut, authFetch }),
    [session, loading, signOut, authFetch]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

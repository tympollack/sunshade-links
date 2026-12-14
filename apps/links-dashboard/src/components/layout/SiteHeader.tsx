'use client';

import Link from 'next/link';
import { useAuth } from '../auth/AuthProvider';

export function SiteHeader() {
  const { session, loading, signOut } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex min-h-8 items-center gap-2.5" aria-label="SunShade Links home">
          <img src="/sunshade-logo.svg" alt="" className="h-8 w-8" />
          <span className="hidden sm:inline text-sm font-bold tracking-tight text-white">
            SunShade <span className="text-amber-400">Links</span>
          </span>
        </Link>
        <nav className="flex items-center gap-3 overflow-x-auto text-xs font-mono text-slate-400">
          <Link href="/" className="inline-flex min-h-8 min-w-8 items-center justify-center whitespace-nowrap px-1 hover:text-slate-100">Home</Link>
          <Link href="/links" className="inline-flex min-h-8 min-w-8 items-center justify-center whitespace-nowrap px-1 hover:text-slate-100">Dashboard</Link>
          {!loading && session ? (
            <>
              <Link href="/links/account/profile" className="inline-flex min-h-8 min-w-8 items-center justify-center whitespace-nowrap px-1 hover:text-slate-100">Profile</Link>
              <Link href="/links/account/settings" className="inline-flex min-h-8 min-w-8 items-center justify-center whitespace-nowrap px-1 hover:text-slate-100">Settings</Link>
              <button type="button" onClick={() => void signOut()} className="min-h-8 rounded-md border border-slate-700 px-3 text-slate-200 hover:border-slate-500">
                Sign out
              </button>
            </>
          ) : (
            <Link href="/login" className="min-h-8 rounded-md bg-amber-500 px-3 py-2 font-semibold text-slate-950 hover:bg-amber-400">
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

'use client';

export const runtime = 'edge';

import Link from 'next/link';
import { GlassCard, Skeleton } from '@digitalcanopy/ui';
import { useAuth } from '@/components/auth/AuthProvider';

function metadataValue(metadata: unknown, keys: string[]): string | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const record = metadata as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function formatDate(value?: string | null): string {
  if (!value) return 'Not available';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not available';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function providerList(user: any): string[] {
  const appProviders = Array.isArray(user?.app_metadata?.providers) ? user.app_metadata.providers : [];
  const identityProviders = Array.isArray(user?.identities)
    ? user.identities.map((identity: any) => identity?.provider).filter(Boolean)
    : [];
  return Array.from(new Set([...appProviders, ...identityProviders].map((provider) => String(provider))));
}

export default function ProfilePage() {
  const { session, loading, signOut } = useAuth();
  const user = session?.user as any;
  const displayName = metadataValue(user?.user_metadata, ['full_name', 'display_name', 'name']) || user?.email || 'SunShade member';
  const avatarUrl = metadataValue(user?.user_metadata, ['avatar_url', 'picture']);
  const providers = user ? providerList(user) : [];

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl p-6">
        <Skeleton height={180} tone="slate" />
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Skeleton height={150} tone="slate" />
          <Skeleton height={150} tone="slate" />
        </div>
      </main>
    );
  }

  if (!session || !user) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center p-6 text-center">
        <h1 className="text-2xl font-bold text-white">Sign in to view your profile</h1>
        <p className="mt-3 text-sm text-slate-400">Profiles use the authenticated SunShade SSO session. No local or fallback identity data is shown.</p>
        <Link href="/login?next=/links/account/profile" className="mt-6 rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400">
          Sign in with SunShade
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-4xl p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.25em] text-amber-400">Profile</p>
          <h1 className="mt-2 text-2xl font-semibold text-white">SunShade identity</h1>
          <p className="mt-1 text-sm text-slate-400">Authenticated account details and Links workspace surfaces.</p>
        </div>
        <button type="button" onClick={() => void signOut()} className="min-h-9 rounded-md border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500">
          Sign out
        </button>
      </div>

      <GlassCard padding="lg" className="mt-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          {avatarUrl ? (
            <img src={avatarUrl} alt="" className="h-20 w-20 rounded-2xl border border-amber-500/30 object-cover" />
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-2xl font-bold text-amber-300" aria-hidden="true">
              {displayName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-xl font-semibold text-white">{displayName}</h2>
            <p className="mt-1 break-all text-sm text-slate-300">{user.email || 'No email exposed by identity provider'}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {providers.length > 0 ? providers.map((provider) => (
                <span key={provider} className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-mono text-slate-300">
                  {provider}
                </span>
              )) : (
                <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-mono text-slate-300">SunShade SSO</span>
              )}
            </div>
          </div>
        </div>
      </GlassCard>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <GlassCard padding="md">
          <h2 className="text-sm font-semibold text-white">Session details</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div>
              <dt className="text-xs font-mono uppercase tracking-wider text-slate-500">Last sign in</dt>
              <dd className="mt-1 text-slate-300">{formatDate(user.last_sign_in_at)}</dd>
            </div>
            <div>
              <dt className="text-xs font-mono uppercase tracking-wider text-slate-500">Account created</dt>
              <dd className="mt-1 text-slate-300">{formatDate(user.created_at)}</dd>
            </div>
            <div>
              <dt className="text-xs font-mono uppercase tracking-wider text-slate-500">User ID</dt>
              <dd className="mt-1 break-all font-mono text-xs text-slate-400">{user.id}</dd>
            </div>
          </dl>
        </GlassCard>

        <GlassCard padding="md">
          <h2 className="text-sm font-semibold text-white">Links workspace</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">Manage campaign links, public bio infrastructure, and local dashboard preferences.</p>
          <div className="mt-4 grid gap-2">
            <Link href="/links" className="rounded-lg border border-slate-800 px-3 py-2 text-sm text-slate-200 hover:border-amber-500/40 hover:text-amber-300">Open link dashboard</Link>
            <Link href="/bio" className="rounded-lg border border-slate-800 px-3 py-2 text-sm text-slate-200 hover:border-amber-500/40 hover:text-amber-300">Open bio page builder</Link>
            <Link href="/links/account/settings" className="rounded-lg border border-slate-800 px-3 py-2 text-sm text-slate-200 hover:border-amber-500/40 hover:text-amber-300">Open Links settings</Link>
          </div>
        </GlassCard>
      </div>

      <p className="mt-5 text-xs leading-5 text-slate-500">
        Identity authentication is provided by SunShade SSO. Links displays only fields present in the active session and does not maintain a duplicate profile database.
      </p>
    </main>
  );
}

'use client';

export const runtime = 'edge';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GlassCard, Skeleton } from '@digitalcanopy/ui';
import { useAuth } from '@/components/auth/AuthProvider';
import { sanitizeChannelTag } from '@/lib/linksPreferences';
import { useLinksPreferences } from '@/lib/useLinksPreferences';
import { linksEcosystemUrlsForHostname } from '@/lib/linksEcosystem';

export default function SettingsPage() {
  const { session, loading, signOut } = useAuth();
  const { preferences, loaded, legacyPreferences, updatePreferences, importLegacyPreferences } = useLinksPreferences(session?.user?.id);
  const [channelInput, setChannelInput] = useState('');
  const [saved, setSaved] = useState(false);
  const [hubOrigin, setHubOrigin] = useState('https://hub.sunshade.icu');

  useEffect(() => {
    setHubOrigin(linksEcosystemUrlsForHostname(window.location.hostname).hub);
  }, []);

  useEffect(() => {
    if (loaded) setChannelInput(preferences.defaultChannelTag);
  }, [loaded, preferences.defaultChannelTag]);

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl p-6">
        <Skeleton height={160} tone="slate" />
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Skeleton height={180} tone="slate" />
          <Skeleton height={180} tone="slate" />
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center p-6 text-center">
        <h1 className="text-2xl font-bold text-white">Sign in to manage settings</h1>
        <p className="mt-3 text-sm text-slate-400">Dashboard preferences are tied to your browser and account session.</p>
        <Link href="/login?next=/links/account/settings" className="mt-6 rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400">
          Sign in with SunShade
        </Link>
      </main>
    );
  }

  const sanitizedChannelInput = sanitizeChannelTag(channelInput);

  const saveChannelDefault = () => {
    updatePreferences({ defaultChannelTag: sanitizedChannelInput });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };

  return (
    <main className="mx-auto w-full max-w-4xl p-4 sm:p-6">
      <div>
        <p className="text-xs font-mono uppercase tracking-[0.25em] text-amber-400">Settings</p>
        <h1 className="mt-2 text-2xl font-semibold text-white">Links settings</h1>
        <p className="mt-1 text-sm text-slate-400">Real dashboard preferences and session controls. Browser preferences are stored locally, not in a hidden server-side profile.</p>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <GlassCard padding="md">
          <h2 className="text-sm font-semibold text-white">Dashboard preferences</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">These settings are applied immediately to Links dashboard surfaces in this browser.</p>

          <fieldset className="mt-5">
            <legend className="text-xs font-mono uppercase tracking-wider text-slate-500">Channel row density</legend>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {([
                ['comfortable', 'Comfortable', 'More breathing room for occasional campaign management.'],
                ['compact', 'Compact', 'Tighter rows for scanning larger channel sets.'],
              ] as const).map(([value, label, description]) => (
                <label key={value} className={`cursor-pointer rounded-lg border p-3 transition ${preferences.density === value ? 'border-amber-500/60 bg-amber-500/10' : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'}`}>
                  <input
                    type="radio"
                    name="density"
                    value={value}
                    checked={preferences.density === value}
                    onChange={() => updatePreferences({ density: value })}
                    className="sr-only"
                  />
                  <span className="block text-sm font-medium text-slate-100">{label}</span>
                  <span className="mt-1 block text-xs leading-5 text-slate-400">{description}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {legacyPreferences ? (
            <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
              <p className="text-xs leading-5 text-amber-100">
                Existing browser preferences were saved before account-specific settings: {legacyPreferences.density} density
                {legacyPreferences.defaultChannelTag ? `, default channel ${legacyPreferences.defaultChannelTag}` : ', no default channel'}.
              </p>
              <button type="button" onClick={importLegacyPreferences} className="mt-2 rounded-lg border border-amber-400/50 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/10">
                Import into this account
              </button>
            </div>
          ) : null}

          <div className="mt-5">
            <label htmlFor="default-channel" className="text-xs font-mono uppercase tracking-wider text-slate-500">Default new channel tag</label>
            <div className="mt-2 flex gap-2">
              <input
                id="default-channel"
                value={channelInput}
                onChange={(event) => {
                  setChannelInput(event.target.value);
                  setSaved(false);
                }}
                placeholder="newsletter"
                className="min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-amber-500/60"
              />
              <button type="button" onClick={saveChannelDefault} className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400">
                Save
              </button>
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Used when adding a channel from a campaign detail page. Letters, numbers, dashes, and underscores only; leave blank for no default.
              {channelInput !== sanitizedChannelInput ? <span className="block text-amber-300">Will save as “{sanitizedChannelInput || 'blank'}”.</span> : null}
              {saved ? <span className="block text-emerald-300">Preference saved.</span> : null}
            </p>
          </div>
        </GlassCard>

        <div className="space-y-4">
          <GlassCard padding="md">
            <h2 className="text-sm font-semibold text-white">Session & account</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-xs font-mono uppercase tracking-wider text-slate-500">Signed in as</dt>
                <dd className="mt-1 break-all text-slate-300">{session.user.email || 'SunShade member'}</dd>
              </div>
              <div>
                <dt className="text-xs font-mono uppercase tracking-wider text-slate-500">Identity provider</dt>
                <dd className="mt-1 text-slate-300">SunShade SSO</dd>
              </div>
            </dl>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/links/account/profile" className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500">View profile</Link>
              <button type="button" onClick={() => void signOut()} className="rounded-lg border border-rose-500/40 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/10">Sign out</button>
            </div>
          </GlassCard>

          <GlassCard padding="md">
            <h2 className="text-sm font-semibold text-white">Ecosystem navigation</h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">Move between the Links workspace and adjacent SunShade surfaces without losing the current environment.</p>
            <div className="mt-4 grid gap-2">
              <Link href="/links" className="rounded-lg border border-slate-800 px-3 py-2 text-sm text-slate-200 hover:border-amber-500/40 hover:text-amber-300">Links dashboard</Link>
              <Link href="/bio" className="rounded-lg border border-slate-800 px-3 py-2 text-sm text-slate-200 hover:border-amber-500/40 hover:text-amber-300">Bio page builder</Link>
              <a href={hubOrigin} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-slate-800 px-3 py-2 text-sm text-slate-200 hover:border-amber-500/40 hover:text-amber-300">SunShade Hub</a>
            </div>
          </GlassCard>
        </div>
      </div>
    </main>
  );
}

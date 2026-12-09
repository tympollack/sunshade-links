'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GlassCard, Skeleton } from '@digitalcanopy/ui';

interface PublicStats {
  activeChannels: number;
  activeCampaigns: number;
  totalClicks: number;
  avgTrustScore: number | null;
}

export default function HomePage() {
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/v1/stats/public')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.success) setStats(json.data);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="min-h-[calc(100dvh-57px)] bg-[radial-gradient(circle_at_top,rgba(245,158,11,0.13),transparent_38rem)] px-4 py-14 sm:px-6">
      <section className="mx-auto max-w-5xl text-center">
        <img src="/sunshade-logo.svg" alt="SunShade logo" className="mx-auto h-20 w-20" />
        <p className="mt-6 text-xs font-mono uppercase tracking-[0.3em] text-amber-400">SunShade Links</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-white sm:text-5xl">
          Short links that respect your audience.
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base">
          SunShade Links gives creators one memorable link for every campaign, channel-aware short URLs,
          privacy-preserving click telemetry, and trust signals that help people understand where a link will take them.
          No surveillance pixels, no cookie banners, no mystery redirects.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/links" className="rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400">
            Open dashboard
          </Link>
          <Link href="/login" className="rounded-xl border border-slate-700 px-5 py-3 text-sm font-semibold text-slate-200 hover:border-amber-500/50">
            Sign in with SunShade
          </Link>
        </div>
      </section>

      <section className="mx-auto mt-14 grid max-w-5xl gap-4 sm:grid-cols-3">
        {loading ? (
          <>
            <Skeleton height={112} />
            <Skeleton height={112} />
            <Skeleton height={112} />
          </>
        ) : (
          <>
            <GlassCard padding="md" className="text-center">
              <div className="text-3xl font-bold text-white">{stats?.activeCampaigns ?? 0}</div>
              <div className="mt-1 text-xs font-mono uppercase tracking-wider text-slate-400">Active campaigns</div>
            </GlassCard>
            <GlassCard padding="md" className="text-center">
              <div className="text-3xl font-bold text-white">{stats?.totalClicks ?? 0}</div>
              <div className="mt-1 text-xs font-mono uppercase tracking-wider text-slate-400">Privacy-safe clicks</div>
            </GlassCard>
            <GlassCard padding="md" className="text-center">
              <div className="text-3xl font-bold text-white">{stats?.avgTrustScore ?? '—'}</div>
              <div className="mt-1 text-xs font-mono uppercase tracking-wider text-slate-400">Average trust score</div>
            </GlassCard>
          </>
        )}
      </section>

      <section className="mx-auto mt-14 grid max-w-5xl gap-4 md:grid-cols-3">
        <GlassCard padding="md">
          <h2 className="font-semibold text-white">One link, every channel</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">Create a campaign slug once, then use channel-specific URLs for social posts, QR codes, newsletters, and direct sharing.</p>
        </GlassCard>
        <GlassCard padding="md">
          <h2 className="font-semibold text-white">Measurement without surveillance</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">Aggregate click telemetry shows what is working while invasive tracking parameters are stripped before visitors reach the destination.</p>
        </GlassCard>
        <GlassCard padding="md">
          <h2 className="font-semibold text-white">Trust before the redirect</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">Trust scoring and warning interstitials help protect audiences when destinations degrade, expire, or behave suspiciously.</p>
        </GlassCard>
      </section>
    </main>
  );
}

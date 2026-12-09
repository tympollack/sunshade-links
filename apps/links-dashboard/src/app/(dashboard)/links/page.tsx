"use client";

export const runtime = "edge";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Modal, Skeleton } from "@digitalcanopy/ui";
import { useAuth } from "@/components/auth/AuthProvider";
import { fetchAllLinkRows } from "@/lib/linkRowsClient";

interface LinkRow {
  id: string;
  slug: string;
  title?: string;
  destination_url: string;
  channel_tag?: string;
  clicks?: number;
  total_clicks?: number;
  trust_score?: number;
  is_active?: boolean;
  created_at?: string;
}

interface Campaign {
  slug: string;
  title: string;
  destination: string;
  channelCount: number;
  totalClicks: number;
  trustScore: number;
  rows: LinkRow[];
}

function groupCampaigns(rows: LinkRow[]): Campaign[] {
  const groups = new Map<string, LinkRow[]>();
  for (const row of rows) {
    if (!groups.has(row.slug)) groups.set(row.slug, []);
    groups.get(row.slug)!.push(row);
  }
  return Array.from(groups.entries()).map(([slug, groupRows]) => {
    const direct = groupRows.find((row) => (row.channel_tag || "direct") === "direct");
    const canonical = direct || groupRows[0];
    return {
      slug,
      title: canonical.title || slug,
      destination: canonical.destination_url,
      channelCount: groupRows.length,
      totalClicks: groupRows.reduce((sum, row) => sum + Number(row.clicks ?? row.total_clicks ?? 0), 0),
      trustScore: Math.round(canonical.trust_score ?? 100),
      rows: groupRows,
    };
  });
}

export default function LinksListingPage() {
  const { session, loading: authLoading, authFetch } = useAuth();
  const [rows, setRows] = useState<LinkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteCampaign, setDeleteCampaign] = useState<Campaign | null>(null);
  const [mutating, setMutating] = useState(false);
  const [slug, setSlug] = useState("");
  const [title, setTitle] = useState("");
  const [destination, setDestination] = useState("");
  const [password, setPassword] = useState("");

  const load = useCallback(async () => {
    if (!session) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchAllLinkRows<LinkRow>(authFetch));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load links");
    } finally {
      setLoading(false);
    }
  }, [authFetch, session]);

  useEffect(() => {
    if (!authLoading) void load();
  }, [authLoading, load]);

  const campaigns = useMemo(() => groupCampaigns(rows), [rows]);

  const closeCreateModal = useCallback(() => setCreateOpen(false), []);
  const closeDeleteModal = useCallback(() => setDeleteCampaign(null), []);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setMutating(true);
    setError(null);
    try {
      const res = await authFetch("/api/v1/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: slug.trim(),
          title: title.trim() || slug.trim(),
          destination_url: destination.trim(),
          channel_tag: "direct",
          password: password || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error || `Create failed (${res.status})`);
      setCreateOpen(false);
      setSlug("");
      setTitle("");
      setDestination("");
      setPassword("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setMutating(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteCampaign) return;
    setMutating(true);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/links?slug=${encodeURIComponent(deleteCampaign.slug)}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error || `Delete failed (${res.status})`);
      setDeleteCampaign(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setMutating(false);
    }
  };

  if (authLoading) {
    return <main className="mx-auto max-w-5xl p-6"><Skeleton height={180} /></main>;
  }

  if (!session) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center p-6 text-center">
        <h1 className="text-2xl font-bold text-white">Sign in to manage links</h1>
        <p className="mt-3 text-sm text-slate-400">Your campaigns, channel URLs, and telemetry are private to your SunShade workspace.</p>
        <Link href="/login?next=/links" className="mt-6 rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400">
          Sign in with SunShade
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-[calc(100dvh-57px)] w-full max-w-5xl p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">All Tracked Links</h1>
          <p className="text-xs text-slate-400">Live campaigns loaded from the SunShade Links service.</p>
        </div>
        <button type="button" onClick={() => setCreateOpen(true)} className="min-h-9 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400">
          + Create Link
        </button>
      </div>

      {error && <div role="alert" className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error}</div>}

      <div className="mt-6 space-y-3">
        {loading ? (
          <><Skeleton height={86} /><Skeleton height={86} /><Skeleton height={86} /></>
        ) : campaigns.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-500">No campaigns yet. Create your first short link.</div>
        ) : (
          campaigns.map((item) => (
            <div key={item.slug} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-amber-500/40">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <Link href={`/links/${item.slug}`} className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-100">/{item.slug}</span>
                    <span className="text-xs text-slate-500">·</span>
                    <span className="text-xs text-slate-300">{item.title}</span>
                  </div>
                  <p className="mt-1 max-w-xl truncate font-mono text-xs text-slate-400">→ {item.destination}</p>
                </Link>
                <div className="flex items-center gap-4 text-xs font-mono text-slate-400">
                  <span>{item.channelCount} channels</span>
                  <span>{item.totalClicks} clicks</span>
                  <span className="text-emerald-400">Trust {item.trustScore}/100</span>
                  <button type="button" onClick={() => setDeleteCampaign(item)} className="min-h-8 rounded border border-rose-500/30 px-2 text-rose-300 hover:bg-rose-500/10">Delete</button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <Modal isOpen={createOpen} onClose={closeCreateModal} title="Create New Link" size="sm">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-mono text-slate-300">Short Slug</label>
            <input required pattern="[A-Za-z0-9_-]+" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="summer-launch" className="w-full rounded border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-100" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-mono text-slate-300">Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Launch campaign" className="w-full rounded border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-100" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-mono text-slate-300">Destination URL</label>
            <input required type="url" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="https://sunshade.icu/launch" className="w-full rounded border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-100" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-mono text-slate-300">Password protection (optional)</label>
            <input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave blank for a public link" className="w-full rounded border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-100" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={closeCreateModal} className="rounded bg-slate-800 px-3 py-2 text-xs text-slate-300">Cancel</button>
            <button disabled={mutating} type="submit" className="rounded bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50">{mutating ? "Creating…" : "Create Link"}</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!deleteCampaign} onClose={closeDeleteModal} title="Delete link campaign?" size="sm">
        <p className="text-sm leading-6 text-slate-400">This will delete <strong className="text-slate-200">/{deleteCampaign?.slug}</strong> and all {deleteCampaign?.channelCount} channel rows. This cannot be undone.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={closeDeleteModal} className="rounded bg-slate-800 px-3 py-2 text-xs text-slate-300">Cancel</button>
          <button type="button" disabled={mutating} onClick={confirmDelete} className="rounded bg-rose-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{mutating ? "Deleting…" : "Delete Campaign"}</button>
        </div>
      </Modal>
    </main>
  );
}

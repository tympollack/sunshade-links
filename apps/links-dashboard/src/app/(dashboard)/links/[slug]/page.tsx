"use client";

export const runtime = "edge";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { Modal, Skeleton } from "@digitalcanopy/ui";
import { ChannelRow, ChannelData, formatVanityUrl } from "@/components/links/ChannelRow";
import { TrustBadge } from "@/components/trust/TrustBadge";
import { TrustDrawer } from "@/components/trust/TrustDrawer";
import { useAuth } from "@/components/auth/AuthProvider";
import { useLinkRows } from "@/lib/useLinkRows";
import { useLinksPreferences } from "@/lib/useLinksPreferences";
import { PRODUCTION_LINKS_DOMAIN, resolveLinksDomain } from "@/lib/linksDomain";

interface PageProps {
  params: Promise<{ slug: string }>;
}

interface ApiLinkRow {
  id: string;
  slug: string;
  title?: string;
  destination_url: string;
  channel_tag?: string;
  clicks?: number;
  total_clicks?: number;
  trust_score?: number;
  trust_flags?: Record<string, unknown> | string[];
  created_at?: string;
}

function toChannel(row: ApiLinkRow): ChannelData {
  return {
    id: row.id,
    slug: row.slug,
    channel: row.channel_tag || "direct",
    destination: row.destination_url,
    clicks: Number(row.clicks ?? row.total_clicks ?? 0),
    trustScore: row.trust_score ?? undefined,
  };
}

function trustFlags(row?: ApiLinkRow): string[] {
  if (!row?.trust_flags) return [];
  if (Array.isArray(row.trust_flags)) return row.trust_flags.map(String);
  return Object.keys(row.trust_flags).filter((key) => Boolean((row.trust_flags as Record<string, unknown>)[key]));
}

export default function LinkChannelsPage({ params }: PageProps) {
  const unwrappedParams = React.use(params);
  const slug = unwrappedParams.slug;
  const { session, loading: authLoading, authFetch } = useAuth();
  const rowsQuery = `slug=${encodeURIComponent(slug)}`;
  const {
    rows,
    loading,
    refreshing,
    error: loadError,
    reload,
  } = useLinkRows<ApiLinkRow>({ session, authLoading, authFetch, query: rowsQuery });
  const [error, setError] = useState<string | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<ChannelData | null>(null);
  const [trustRow, setTrustRow] = useState<ApiLinkRow | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChannelData | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [newChannel, setNewChannel] = useState("");
  const [newDestination, setNewDestination] = useState("");
  const [linksDomain, setLinksDomain] = useState(PRODUCTION_LINKS_DOMAIN);
  const { preferences } = useLinksPreferences(session?.user?.id);

  useEffect(() => {
    setLinksDomain(resolveLinksDomain(window.location.hostname));
  }, []);

  const channels = useMemo(() => rows.map(toChannel), [rows]);
  const directRow = rows.find((row) => (row.channel_tag || "direct") === "direct");
  const canonicalRow = directRow || rows[0];
  const campaignTrust = canonicalRow?.trust_score ?? 100;
  const totalClicks = rows.reduce((sum, row) => sum + Number(row.clicks ?? row.total_clicks ?? 0), 0);

  const openCreateModal = useCallback(() => {
    if (!newChannel && preferences.defaultChannelTag) setNewChannel(preferences.defaultChannelTag);
    setCreateOpen(true);
  }, [newChannel, preferences.defaultChannelTag]);
  const closeCreateModal = useCallback(() => setCreateOpen(false), []);
  const closeDeleteModal = useCallback(() => setDeleteTarget(null), []);
  const closeQrModal = useCallback(() => setSelectedChannel(null), []);

  const openQr = async (channel: ChannelData) => {
    setSelectedChannel(channel);
    try {
      const url = formatVanityUrl(channel.slug, channel.channel, linksDomain);
      setQrDataUrl(await QRCode.toDataURL(url, {
        width: 260,
        margin: 1,
        color: { dark: "#020617", light: "#ffffff" },
      }));
    } catch {
      setQrDataUrl(null);
    }
  };

  const createChannel = async (event: React.FormEvent) => {
    event.preventDefault();
    setMutating(true);
    setError(null);
    try {
      const res = await authFetch("/api/v1/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          title: canonicalRow?.title || slug,
          destination_url: newDestination.trim() || canonicalRow?.destination_url,
          channel_tag: newChannel.trim().toLowerCase().replace(/[^a-z0-9_-]/g, ""),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error || `Create failed (${res.status})`);
      setCreateOpen(false);
      setNewChannel("");
      setNewDestination("");
      await reload({ invalidateOthers: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setMutating(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setMutating(true);
    setError(null);
    try {
      const res = await authFetch(`/api/v1/links/${encodeURIComponent(deleteTarget.id)}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error || `Delete failed (${res.status})`);
      setDeleteTarget(null);
      await reload({ invalidateOthers: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setMutating(false);
    }
  };

  if (authLoading) {
    return <main className="mx-auto max-w-4xl p-6"><Skeleton height={180} /></main>;
  }

  if (!session) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center p-6 text-center">
        <h1 className="text-2xl font-bold text-white">Sign in to view /{slug}</h1>
        <p className="mt-3 text-sm text-slate-400">Link channels and telemetry are private workspace data.</p>
        <Link href={`/login?next=/links/${encodeURIComponent(slug)}`} className="mt-6 rounded-xl bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400">
          Sign in with SunShade
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-[calc(100dvh-57px)] w-full max-w-4xl p-4 sm:p-6 pb-[env(safe-area-inset-bottom,24px)]">
      <div className="flex items-center justify-between gap-3">
        <Link href="/links" className="text-xs font-mono text-slate-400 hover:text-slate-100">← Back to links</Link>
        <button type="button" onClick={openCreateModal} className="min-h-9 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400">
          + Add Channel
        </button>
      </div>

      {refreshing && rows.length > 0 ? (
        <p className="mt-2 text-[11px] font-mono text-slate-500" role="status">Refreshing in background…</p>
      ) : null}

      {(error || loadError) && <div role="alert" className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">{error || loadError}</div>}

      {loading ? (
        <div className="mt-6 space-y-3"><Skeleton height={96} /><Skeleton height={70} /><Skeleton height={70} /></div>
      ) : rows.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-slate-800 p-8 text-center">
          <h1 className="font-mono text-lg font-semibold text-slate-100">/{slug}</h1>
          <p className="mt-2 text-sm text-slate-400">No server-backed channels exist for this campaign.</p>
        </div>
      ) : (
        <>
          <section className="mt-6 rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div className="min-w-0">
                <h1 className="font-mono text-xl font-semibold text-slate-100">/{slug}</h1>
                <p className="mt-1 break-all font-mono text-xs text-slate-400">→ {canonicalRow?.destination_url}</p>
                <p className="mt-2 text-xs text-slate-500">{rows.length} channel rows · {totalClicks} privacy-safe clicks</p>
              </div>
              <button type="button" onClick={() => canonicalRow && setTrustRow(canonicalRow)} className="shrink-0 text-left">
                <TrustBadge score={campaignTrust} size="md" />
              </button>
            </div>
          </section>

          <section className="mt-6 space-y-2">
            <h2 className="text-xs font-mono uppercase tracking-wider text-slate-400">Live channel rows</h2>
            {channels.map((channel) => {
              const row = rows.find((item) => item.id === channel.id);
              return (
                <ChannelRow
                  key={channel.id}
                  data={channel}
                  domain={linksDomain}
                  onDelete={(id) => {
                    const target = channels.find((item) => item.id === id);
                    if (target) setDeleteTarget(target);
                  }}
                  onOpenQr={openQr}
                  onOpenTrust={() => row && setTrustRow(row)}
                  density={preferences.density}
                />
              );
            })}
          </section>
        </>
      )}

      <Modal isOpen={createOpen} onClose={closeCreateModal} title={`Add channel to /${slug}`} size="sm">
        <form onSubmit={createChannel} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-mono text-slate-300">Channel tag</label>
            <input required value={newChannel} onChange={(e) => setNewChannel(e.target.value)} placeholder="x, bsky, qr, newsletter" className="w-full rounded border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-100" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-mono text-slate-300">Destination override (optional)</label>
            <input type="url" value={newDestination} onChange={(e) => setNewDestination(e.target.value)} placeholder={canonicalRow?.destination_url || "https://example.com"} className="w-full rounded border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-100" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={closeCreateModal} className="rounded bg-slate-800 px-3 py-2 text-xs text-slate-300">Cancel</button>
            <button disabled={mutating} type="submit" className="rounded bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50">{mutating ? "Adding…" : "Add Channel"}</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!deleteTarget} onClose={closeDeleteModal} title="Delete channel?" size="sm">
        <p className="text-sm leading-6 text-slate-400">Delete the <strong className="text-slate-200">{deleteTarget?.channel}</strong> channel for <strong className="text-slate-200">/{deleteTarget?.slug}</strong>? This cannot be undone.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={closeDeleteModal} className="rounded bg-slate-800 px-3 py-2 text-xs text-slate-300">Cancel</button>
          <button type="button" disabled={mutating} onClick={confirmDelete} className="rounded bg-rose-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{mutating ? "Deleting…" : "Delete Channel"}</button>
        </div>
      </Modal>

      <Modal isOpen={!!selectedChannel} onClose={closeQrModal} title="QR Code" size="sm">
        {selectedChannel && (
          <div className="text-center">
            <p className="mb-4 break-all font-mono text-xs text-amber-300">{formatVanityUrl(selectedChannel.slug, selectedChannel.channel, linksDomain)}</p>
            {qrDataUrl ? <img src={qrDataUrl} alt="QR code" className="mx-auto rounded-xl border border-slate-800" /> : <p className="text-sm text-slate-400">QR generation failed.</p>}
          </div>
        )}
      </Modal>

      {trustRow && (
        <TrustDrawer
          isOpen={!!trustRow}
          onClose={() => setTrustRow(null)}
          slug={trustRow.slug}
          destinationUrl={trustRow.destination_url}
          trustScore={trustRow.trust_score ?? 100}
          flags={trustFlags(trustRow)}
          domain={linksDomain}
        />
      )}
    </main>
  );
}

import type { AuthFetch } from "@/components/auth/AuthProvider";
import { fetchAllLinkRows } from "@/lib/linkRowsClient";

interface LinkRowsCacheEntry<T = unknown> {
  rows: T[];
  updatedAt: number;
}

const MAX_CACHE_ENTRIES = 100;
export const LINK_ROWS_CACHE_TTL_MS = 60_000;
const cache = new Map<string, LinkRowsCacheEntry<unknown>>();
const inflight = new Map<string, { promise: Promise<unknown[]>; epoch: number }>();
const invalidationEpochs = new Map<string, number>();

function normalizeQuery(query = ""): string {
  return query.trim().replace(/^\?/, "");
}

export function linkRowsCacheKey(userId: string, query = ""): string {
  return `${userId || "anonymous"}::${normalizeQuery(query) || "__all__"}`;
}

function pruneCache() {
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (!oldestKey) return;
    cache.delete(oldestKey);
  }
}

export function readLinkRowsCache<T>(key: string): LinkRowsCacheEntry<T> | null {
  const entry = (cache.get(key) as LinkRowsCacheEntry<T> | undefined) || null;
  if (!entry) return null;
  // Cached workspace data is an optimization, not an authorization decision.
  // Keep the reuse window short so workspace revocation cannot expose rows in
  // this tab long after the server would have rejected the same read.
  if (Date.now() - entry.updatedAt > LINK_ROWS_CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry;
}

export function writeLinkRowsCache<T>(key: string, rows: T[]): LinkRowsCacheEntry<T> {
  const entry = { rows, updatedAt: Date.now() };
  cache.set(key, entry as LinkRowsCacheEntry<unknown>);
  pruneCache();
  return entry;
}

function invalidationEpoch(userId: string): number {
  return invalidationEpochs.get(userId || "anonymous") || 0;
}

function bumpInvalidationEpoch(userId: string) {
  const normalizedUserId = userId || "anonymous";
  invalidationEpochs.set(normalizedUserId, invalidationEpoch(normalizedUserId) + 1);
}

export function invalidateLinkRowsCache(userId: string, exceptKey?: string) {
  bumpInvalidationEpoch(userId);
  const prefix = `${userId || "anonymous"}::`;
  for (const key of Array.from(cache.keys())) {
    if (key.startsWith(prefix) && key !== exceptKey) cache.delete(key);
  }
}

export function clearLinkRowsCache() {
  cache.clear();
  inflight.clear();
  invalidationEpochs.clear();
}

function slugFromQuery(query: string): string | null {
  const normalized = normalizeQuery(query);
  if (!normalized) return null;
  try {
    return new URLSearchParams(normalized).get("slug");
  } catch {
    return null;
  }
}

function rowMatchesSlug(row: unknown, slug: string): boolean {
  return Boolean(row && typeof row === "object" && (row as { slug?: unknown }).slug === slug);
}

/**
 * Returns the best immediately renderable rows for a query. Exact query cache
 * wins, including an empty result. Detail queries can additionally reuse rows
 * from the workspace-wide list cache so list → detail navigation does not flash
 * skeletons while a targeted revalidation runs.
 */
export function readInitialLinkRows<T>(userId: string, query = ""): { rows: T[]; isCached: boolean } {
  const exactKey = linkRowsCacheKey(userId, query);
  const exact = readLinkRowsCache<T>(exactKey);
  if (exact) return { rows: exact.rows, isCached: true };

  const slug = slugFromQuery(query);
  if (!slug) return { rows: [], isCached: false };

  const allRows = readLinkRowsCache<T>(linkRowsCacheKey(userId));
  if (!allRows) return { rows: [], isCached: false };
  return { rows: allRows.rows.filter((row) => rowMatchesSlug(row, slug)), isCached: true };
}

interface FetchCachedOptions<T> {
  authFetch: AuthFetch;
  userId: string;
  query?: string;
  fetcher?: (authFetch: AuthFetch, query?: string) => Promise<T[]>;
}

/** Fetches with per-user/query inflight dedupe and writes successful results to memory cache. */
export async function fetchLinkRowsCached<T>({
  authFetch,
  userId,
  query = "",
  fetcher = fetchAllLinkRows,
}: FetchCachedOptions<T>): Promise<T[]> {
  const key = linkRowsCacheKey(userId, query);
  const epoch = invalidationEpoch(userId);
  const existing = inflight.get(key);
  if (existing?.epoch === epoch) return existing.promise as Promise<T[]>;

  const request = (async () => {
    const rows = await fetcher(authFetch, normalizeQuery(query));
    // A mutation can invalidate rows while an earlier read is still in flight.
    // Do not let that stale read overwrite fresher post-mutation data.
    if (invalidationEpoch(userId) === epoch) {
      writeLinkRowsCache(key, rows);
    }
    return rows;
  })().finally(() => {
    if (inflight.get(key)?.promise === request) inflight.delete(key);
  });

  inflight.set(key, { promise: request as Promise<unknown[]>, epoch });
  return request;
}

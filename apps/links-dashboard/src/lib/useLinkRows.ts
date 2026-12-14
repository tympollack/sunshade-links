"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AuthFetch } from "@/components/auth/AuthProvider";
import { LinkRowsRequestError } from "@/lib/linkRowsClient";
import {
  fetchLinkRowsCached,
  invalidateLinkRowsCache,
  linkRowsCacheKey,
  readInitialLinkRows,
} from "@/lib/linkRowsCache";

interface SessionLike {
  user?: { id?: string | null } | null;
}

interface UseLinkRowsOptions {
  session: SessionLike | null;
  authLoading: boolean;
  authFetch: AuthFetch;
  query?: string;
}

interface ReloadOptions {
  invalidateOthers?: boolean;
}

/**
 * Workspace-aware stale-while-revalidate loader for link rows.
 *
 * Memory cache is keyed by user + query so account switches cannot reuse rows
 * across tenants. Cached rows remain visible during revalidation; only the
 * first-ever load for a query renders skeletons.
 */
export function useLinkRows<T>({ session, authLoading, authFetch, query = "" }: UseLinkRowsOptions) {
  const userId = session?.user?.id || "";
  const initial = useMemo(() => readInitialLinkRows<T>(userId, query), [userId, query]);
  const [rows, setRows] = useState<T[]>(initial.rows);
  const [loading, setLoading] = useState(!initial.isCached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestVersion = useRef(0);

  const reload = useCallback(async (options: ReloadOptions = {}) => {
    const version = ++requestVersion.current;
    if (!userId) {
      setRows([]);
      setLoading(false);
      setRefreshing(false);
      return [];
    }

    const key = linkRowsCacheKey(userId, query);
    if (options.invalidateOthers) {
      invalidateLinkRowsCache(userId, key);
    }

    const cached = readInitialLinkRows<T>(userId, query);
    if (cached.isCached) {
      setRows(cached.rows);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setRefreshing(true);

    try {
      const freshRows = await fetchLinkRowsCached<T>({ authFetch, userId, query });
      if (version === requestVersion.current) {
        setRows(freshRows);
        setError(null);
      }
      return freshRows;
    } catch (err) {
      if (version === requestVersion.current) {
        setError(err instanceof Error ? err.message : "Unable to load links");
        if (err instanceof LinkRowsRequestError && (err.status === 401 || err.status === 403)) {
          invalidateLinkRowsCache(userId);
          setRows([]);
        } else if (!cached.isCached) {
          setRows([]);
        }
      }
      return [];
    } finally {
      if (version === requestVersion.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [authFetch, query, userId]);

  useEffect(() => {
    const cached = readInitialLinkRows<T>(userId, query);
    setRows(cached.rows);
    setLoading(!cached.isCached);
    if (!authLoading) void reload();
  }, [authLoading, query, reload, userId]);

  return { rows, loading, refreshing, error, reload, setError };
}

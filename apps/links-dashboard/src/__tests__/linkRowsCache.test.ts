import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearLinkRowsCache,
  fetchLinkRowsCached,
  invalidateLinkRowsCache,
  linkRowsCacheKey,
  readInitialLinkRows,
  readLinkRowsCache,
  writeLinkRowsCache,
} from "../lib/linkRowsCache";

interface Row {
  id: string;
  slug: string;
}

const authFetch = vi.fn() as any;

describe("linkRowsCache", () => {
  beforeEach(() => {
    clearLinkRowsCache();
    vi.restoreAllMocks();
  });

  it("keys cache entries by user and query so workspaces cannot share rows", () => {
    writeLinkRowsCache(linkRowsCacheKey("user-a"), [{ id: "a", slug: "launch" }]);
    writeLinkRowsCache(linkRowsCacheKey("user-b"), [{ id: "b", slug: "other" }]);
    writeLinkRowsCache(linkRowsCacheKey("user-a", "slug=launch"), [{ id: "a2", slug: "launch" }]);

    expect(readLinkRowsCache<Row>(linkRowsCacheKey("user-a"))?.rows[0].id).toBe("a");
    expect(readLinkRowsCache<Row>(linkRowsCacheKey("user-b"))?.rows[0].id).toBe("b");
    expect(readLinkRowsCache<Row>(linkRowsCacheKey("user-a", "slug=launch"))?.rows[0].id).toBe("a2");
  });

  it("hydrates detail queries from workspace-wide cached rows without dropping empty matches", () => {
    writeLinkRowsCache(linkRowsCacheKey("user-a"), [
      { id: "1", slug: "launch" },
      { id: "2", slug: "launch" },
      { id: "3", slug: "other" },
    ]);

    expect(readInitialLinkRows<Row>("user-a", "slug=launch")).toEqual({
      rows: [
        { id: "1", slug: "launch" },
        { id: "2", slug: "launch" },
      ],
      isCached: true,
    });
    expect(readInitialLinkRows<Row>("user-a", "slug=missing")).toEqual({ rows: [], isCached: true });
    expect(readInitialLinkRows<Row>("user-b", "slug=launch").isCached).toBe(false);
  });

  it("invalidates other user queries while preserving the actively revalidated key", () => {
    const activeKey = linkRowsCacheKey("user-a", "slug=launch");
    writeLinkRowsCache(linkRowsCacheKey("user-a"), [{ id: "all", slug: "launch" }]);
    writeLinkRowsCache(activeKey, [{ id: "detail", slug: "launch" }]);
    writeLinkRowsCache(linkRowsCacheKey("user-b"), [{ id: "other-user", slug: "launch" }]);

    invalidateLinkRowsCache("user-a", activeKey);

    expect(readLinkRowsCache(linkRowsCacheKey("user-a"))).toBeNull();
    expect(readLinkRowsCache(activeKey)?.rows).toEqual([{ id: "detail", slug: "launch" }]);
    expect(readLinkRowsCache(linkRowsCacheKey("user-b"))?.rows).toEqual([{ id: "other-user", slug: "launch" }]);
  });


  it("does not write stale inflight reads after mutation invalidation", async () => {
    const resolvers: Array<(rows: Row[]) => void> = [];
    const fetcher = vi.fn().mockImplementation(
      () =>
        new Promise<Row[]>((resolve) => {
          resolvers.push(resolve);
        })
    );

    const staleRead = fetchLinkRowsCached<Row>({ authFetch, userId: "user-a", fetcher });
    invalidateLinkRowsCache("user-a");
    const freshRead = fetchLinkRowsCached<Row>({ authFetch, userId: "user-a", fetcher });

    expect(fetcher).toHaveBeenCalledTimes(2);
    resolvers[0]?.([{ id: "stale", slug: "launch" }]);
    await staleRead;
    expect(readLinkRowsCache(linkRowsCacheKey("user-a"))).toBeNull();

    resolvers[1]?.([{ id: "fresh", slug: "launch" }]);
    await freshRead;
    expect(readLinkRowsCache(linkRowsCacheKey("user-a"))?.rows).toEqual([{ id: "fresh", slug: "launch" }]);
  });

  it("dedupes inflight requests per user and query", async () => {
    const resolvers: Array<(rows: Row[]) => void> = [];
    const fetcher = vi.fn().mockImplementation(
      () =>
        new Promise<Row[]>((resolve) => {
          resolvers.push(resolve);
        })
    );

    const first = fetchLinkRowsCached<Row>({ authFetch, userId: "user-a", fetcher });
    const second = fetchLinkRowsCached<Row>({ authFetch, userId: "user-a", fetcher });
    const otherQuery = fetchLinkRowsCached<Row>({ authFetch, userId: "user-a", query: "slug=launch", fetcher });

    expect(fetcher).toHaveBeenCalledTimes(2);
    resolvers[0]?.([{ id: "1", slug: "launch" }]);
    await expect(first).resolves.toEqual([{ id: "1", slug: "launch" }]);
    await expect(second).resolves.toEqual([{ id: "1", slug: "launch" }]);
    expect(readLinkRowsCache(linkRowsCacheKey("user-a"))?.rows).toEqual([{ id: "1", slug: "launch" }]);

    // Complete the independent query request so it does not leak into the next test.
    resolvers[1]?.([{ id: "detail", slug: "launch" }]);
    await otherQuery;
  });
});

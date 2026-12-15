import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../app/api/v1/rss/route";
import * as authGuard from "@/lib/authGuard";
import * as feedSecurity from "@/lib/feedSecurity";
import * as rssSync from "@/lib/rssSync";

describe("RSS proxy API Route /api/v1/rss", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects unauthenticated requests", async () => {
    vi.spyOn(authGuard, "authenticateRequest").mockRejectedValue(
      new authGuard.AuthError("Missing credentials", 401)
    );

    const res = await GET(new NextRequest("http://localhost:3000/api/v1/rss?url=https%3A%2F%2Fexample.com%2Ffeed"));
    expect(res.status).toBe(401);
  });

  it("requires a feed URL", async () => {
    vi.spyOn(authGuard, "authenticateRequest").mockResolvedValue({
      tenantId: "tenant",
      userId: "user",
      role: "member",
      authType: "jwt",
    });

    const res = await GET(new NextRequest("http://localhost:3000/api/v1/rss"));
    expect(res.status).toBe(400);
  });

  it("returns parsed feed data for authenticated public feed requests", async () => {
    vi.spyOn(authGuard, "authenticateRequest").mockResolvedValue({
      tenantId: "tenant",
      userId: "user",
      role: "member",
      authType: "jwt",
    });
    vi.spyOn(feedSecurity, "isPubliclyRoutableFeedUrl").mockResolvedValue(true);
    vi.spyOn(rssSync, "fetchRssFeed").mockImplementation(async (_url, _maxItems, _fetchFn, options) => {
      expect(await options?.validateUrl?.("https://example.com/feed")).toBe(true);
      return { items: [{ title: "Real Post", link: "https://example.com/post" }] };
    });

    const res = await GET(new NextRequest("http://localhost:3000/api/v1/rss?url=https%3A%2F%2Fexample.com%2Ffeed&maxItems=2"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.items[0].title).toBe("Real Post");
  });

  it("returns a successful empty item list for well-formed empty feeds", async () => {
    vi.spyOn(authGuard, "authenticateRequest").mockResolvedValue({
      tenantId: "tenant",
      userId: "user",
      role: "member",
      authType: "jwt",
    });
    vi.spyOn(feedSecurity, "isPubliclyRoutableFeedUrl").mockResolvedValue(true);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
      `<rss version="2.0"><channel><title>Empty</title><link>https://example.com</link><description>No posts yet</description></channel></rss>`,
      { status: 200 }
    ));

    const res = await GET(new NextRequest("http://localhost:3000/api/v1/rss?url=https%3A%2F%2Fexample.com%2Ffeed"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toEqual({ items: [] });
  });

  it("returns a client error for non-public feed URLs", async () => {
    vi.spyOn(authGuard, "authenticateRequest").mockResolvedValue({
      tenantId: "tenant",
      userId: "user",
      role: "member",
      authType: "jwt",
    });
    vi.spyOn(rssSync, "fetchRssFeed").mockResolvedValue({
      items: [],
      error: "Feed URL is not publicly routable",
    });

    const res = await GET(new NextRequest("http://localhost:3000/api/v1/rss?url=http%3A%2F%2F127.0.0.1%2Ffeed"));
    expect(res.status).toBe(400);
  });
});

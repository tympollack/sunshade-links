import { describe, expect, it, vi } from "vitest";
import { hasSafePublicFeedUrlSyntax, isPrivateOrReservedIp, isPubliclyRoutableFeedUrl } from "../lib/feedSecurity";

describe("feedSecurity", () => {
  it("rejects private and reserved IP literals", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.1.2.3")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.10")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("2001:0db8::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("2002::1")).toBe(true);
    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);
    expect(isPrivateOrReservedIp("192.0.0.8")).toBe(true);
    expect(isPrivateOrReservedIp("192.0.0.170")).toBe(true);
    expect(isPrivateOrReservedIp("192.0.2.1")).toBe(true);
    expect(isPrivateOrReservedIp("192.0.78.17")).toBe(false);
  });

  it("rejects local, credentialed, non-default-port, and non-http feed URLs", () => {
    expect(hasSafePublicFeedUrlSyntax("http://localhost/feed.xml")).toBe(false);
    expect(hasSafePublicFeedUrlSyntax("https://feed.internal/rss")).toBe(false);
    expect(hasSafePublicFeedUrlSyntax("https://user:pass@example.com/rss")).toBe(false);
    expect(hasSafePublicFeedUrlSyntax("https://example.com:8443/rss")).toBe(false);
    expect(hasSafePublicFeedUrlSyntax("ftp://example.com/rss")).toBe(false);
    expect(hasSafePublicFeedUrlSyntax("https://example.com/rss")).toBe(true);
  });

  it("fails closed when DNS resolution returns private addresses", async () => {
    const mockFetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      const type = url.includes("type=AAAA") ? 28 : 1;
      return new Response(JSON.stringify({
        Answer: [{ type, data: type === 1 ? "192.168.1.20" : "2001:4860:4860::8888" }],
      }), { status: 200 });
    });

    await expect(isPubliclyRoutableFeedUrl("https://feeds.example.com/rss", mockFetch as any)).resolves.toBe(false);
  });

  it("allows hostnames resolving only to public addresses", async () => {
    const mockFetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      return new Response(JSON.stringify({
        Answer: url.includes("type=A")
          ? [{ type: 1, data: "93.184.216.34" }]
          : [],
      }), { status: 200 });
    });

    await expect(isPubliclyRoutableFeedUrl("https://feeds.example.com/rss", mockFetch as any)).resolves.toBe(true);
  });
});

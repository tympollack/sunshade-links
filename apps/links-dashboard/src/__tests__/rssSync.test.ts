import { describe, it, expect, vi } from "vitest";
import { parseRssXml, wrapFeedLink, fetchRssFeed } from "../lib/rssSync";

describe("wrapFeedLink", () => {
  it("strips surveillance trackers and appends bio_rss channel tag", () => {
    const raw = "https://example.com/post-1?fbclid=track123&utm_source=twitter&keep=val";
    const wrapped = wrapFeedLink(raw, "bio_rss");

    expect(wrapped).toContain("channel=bio_rss");
    expect(wrapped).toContain("utm_source=sunshade_bio");
    expect(wrapped).toContain("keep=val");
    expect(wrapped).not.toContain("fbclid");
  });
});

describe("parseRssXml", () => {
  it("parses RSS 2.0 xml feeds correctly", () => {
    const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0">
      <channel>
        <title>Tech Blog</title>
        <item>
          <title><![CDATA[Introducing New Features]]></title>
          <link>https://tech.example.com/posts/new-features</link>
          <pubDate>Mon, 03 Nov 2026 12:00:00 GMT</pubDate>
          <description>Full overview of features released in November.</description>
        </item>
        <item>
          <title>Release 2.0</title>
          <link>https://tech.example.com/posts/v2</link>
          <pubDate>Sun, 02 Nov 2026 09:30:00 GMT</pubDate>
        </item>
      </channel>
    </rss>`;

    const result = parseRssXml(sampleRss, 5);
    expect(result.error).toBeUndefined();
    expect(result.items).toHaveLength(2);
    expect(result.items[0].title).toBe("Introducing New Features");
    expect(result.items[0].link).toContain("channel=bio_rss");
    expect(result.items[0].description).toBe("Full overview of features released in November.");
    expect(result.items[1].title).toBe("Release 2.0");
  });

  it("parses Atom xml feeds correctly", () => {
    const sampleAtom = `<?xml version="1.0" encoding="utf-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>Atom Feed</title>
      <entry>
        <title>Atom Entry Title</title>
        <link href="https://example.com/entry-1" />
        <published>2026-11-01T10:00:00Z</published>
        <summary>Summary of Atom entry</summary>
      </entry>
    </feed>`;

    const result = parseRssXml(sampleAtom, 5);
    expect(result.error).toBeUndefined();
    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe("Atom Entry Title");
    expect(result.items[0].link).toContain("channel=bio_rss");
  });


  it("rejects non-http feed item links", () => {
    expect(wrapFeedLink("javascript:alert(1)")).toBe("");
    expect(wrapFeedLink("data:text/html,alert(1)")).toBe("");
    expect(wrapFeedLink("file:///etc/passwd")).toBe("");

    const result = parseRssXml(
      `<rss version="2.0"><channel><item><title>Unsafe</title><link>javascript:alert(1)</link></item></channel></rss>`,
      5
    );
    expect(result.items).toHaveLength(0);
  });


  it("preserves scheme-relative feed item links using https", () => {
    expect(wrapFeedLink("//blog.example.com/post")).toContain("https://blog.example.com/post");

    const result = parseRssXml(
      `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Scheme Relative</title><link href="//blog.example.com/latest" /></entry></feed>`,
      5
    );
    expect(result.items).toHaveLength(1);
    expect(result.items[0].link).toContain("https://blog.example.com/latest");
  });

  it("scans malformed feeds without nested backtracking", () => {
    const malformed = `${"<item".repeat(20000)}<title>missing close</title>`;
    const result = parseRssXml(malformed, 5);
    expect(result.items).toHaveLength(0);
  });


  it("preserves feed item offsets when content contains Unicode case-expanding characters", () => {
    const rss = `<rss version="2.0"><channel><item><title>İstanbul release</title><link>https://example.com/story</link></item></channel></rss>`;
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>İstanbul update</title><link rel="alternate" href="https://example.com/atom-story" /></entry></feed>`;

    const rssResult = parseRssXml(rss, 5);
    expect(rssResult.error).toBeUndefined();
    expect(rssResult.items).toHaveLength(1);
    expect(rssResult.items[0].title).toBe("İstanbul release");
    expect(rssResult.items[0].link).toContain("https://example.com/story");

    const atomResult = parseRssXml(atom, 5);
    expect(atomResult.error).toBeUndefined();
    expect(atomResult.items).toHaveLength(1);
    expect(atomResult.items[0].title).toBe("İstanbul update");
    expect(atomResult.items[0].link).toContain("https://example.com/atom-story");
  });

  it("parses populated namespace-prefixed Atom feeds", () => {
    const prefixedAtom = `<atom:feed xmlns:atom="http://www.w3.org/2005/Atom"><atom:entry><atom:title>Prefixed Atom Entry</atom:title><atom:link rel="alternate" href="https://example.com/prefixed-entry" /><atom:published>2026-12-14T12:00:00Z</atom:published></atom:entry></atom:feed>`;

    const result = parseRssXml(prefixedAtom, 5);
    expect(result.error).toBeUndefined();
    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe("Prefixed Atom Entry");
    expect(result.items[0].link).toContain("https://example.com/prefixed-entry");
  });

  it("returns an error for incomplete feed documents instead of a false empty state", () => {
    const incompleteRss = `<rss version="2.0"><channel><title>Broken</title><item><title>Truncated`;
    const incompleteAtom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Truncated`;

    expect(parseRssXml(incompleteRss, 5).error).toBe("No valid RSS or Atom items found in feed");
    expect(parseRssXml(incompleteAtom, 5).error).toBe("No valid RSS or Atom items found in feed");
  });

  it("returns an empty item list for well-formed empty RSS and Atom feeds", () => {
    const emptyRss = `<rss version="2.0"><channel><title>Empty</title><link>https://example.com</link><description>No posts yet</description></channel></rss>`;
    const emptyAtom = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Empty Atom</title></feed>`;

    expect(parseRssXml(emptyRss, 5)).toEqual({ items: [] });
    expect(parseRssXml(emptyAtom, 5)).toEqual({ items: [] });
  });

  it("rejects over-limit feed item links instead of truncating their destinations", () => {
    const longPath = "a".repeat(2100);
    const result = parseRssXml(
      `<rss version="2.0"><channel><item><title>Long link</title><link>https://example.com/${longPath}</link></item></channel></rss>`,
      5
    );

    expect(result.items).toHaveLength(0);
  });

  it("returns error for invalid non-feed content", () => {
    const result = parseRssXml("<html><body>Just HTML</body></html>", 5);
    expect(result.items).toHaveLength(0);
    expect(result.error).toBe("No valid RSS or Atom items found in feed");
  });
});

describe("fetchRssFeed", () => {
  it("fetches feed and parses successfully", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        `<rss version="2.0"><channel><item><title>Fetched Post</title><link>https://fetch.com/1</link></item></channel></rss>`,
        { status: 200 }
      )
    );

    const result = await fetchRssFeed("https://test.com/rss", 2, mockFetch as any);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe("Fetched Post");
  });
});

describe("fetchRssFeed secure redirects", () => {
  it("validates redirect targets before following them", async () => {
    const mockFetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, {
        status: 302,
        headers: { location: "http://127.0.0.1/internal.xml" },
      }));
    const validateUrl = vi.fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const result = await fetchRssFeed("https://example.com/feed.xml", 2, mockFetch as any, { validateUrl });

    expect(result.error).toBe("Feed URL is not publicly routable");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(validateUrl).toHaveBeenNthCalledWith(2, "http://127.0.0.1/internal.xml");
  });

  it("follows validated redirects and parses the final feed", async () => {
    const xml = `<rss version="2.0"><channel><item><title>Redirected Post</title><link>https://example.com/post</link></item></channel></rss>`;
    const mockFetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, {
        status: 301,
        headers: { location: "/feed.xml" },
      }))
      .mockResolvedValueOnce(new Response(xml, { status: 200 }));

    const result = await fetchRssFeed("https://example.com/rss", 2, mockFetch as any, {
      validateUrl: async () => true,
    });

    expect(result.error).toBeUndefined();
    expect(result.items[0]?.title).toBe("Redirected Post");
    expect(mockFetch).toHaveBeenLastCalledWith(
      "https://example.com/feed.xml",
      expect.objectContaining({ redirect: "manual" })
    );
  });
});

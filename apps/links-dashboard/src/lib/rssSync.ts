/**
 * apps/links-dashboard/src/lib/rssSync.ts
 * Real-Time RSS/Atom Feed Synchronization & Clean Attribution Wrapper
 */

export interface RssFeedItem {
  title: string;
  link: string;
  pubDate?: string;
  description?: string;
}

export interface RssFeedResult {
  title?: string;
  description?: string;
  items: RssFeedItem[];
  error?: string;
}

/**
 * Strips XML tags to get clean text
 */
function stripXmlTags(html: string): string {
  return html.replace(/<[^>]*>?/gm, "").trim();
}

/**
 * Normalizes destination URL with clean attribution tags
 */
export function wrapFeedLink(rawUrl: string, channelTag = "bio_rss"): string {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    // Strip common tracker tokens
    const trackerParams = ["fbclid", "gclid", "msclkid", "mc_eid", "utm_source", "utm_medium", "utm_campaign"];
    trackerParams.forEach((param) => url.searchParams.delete(param));

    url.searchParams.set("utm_source", "sunshade_bio");
    url.searchParams.set("channel", channelTag);
    return url.toString();
  } catch {
    return "";
  }
}

/**
 * Parses RSS 2.0 and Atom XML feed content into structured items
 */
export function parseRssXml(xmlText: string, maxItems = 5): RssFeedResult {
  const items: RssFeedItem[] = [];

  try {
    // 1. Check for RSS 2.0 <item>
    const itemRegex = /<item[\s\S]*?<\/item>/gi;
    const itemMatches = xmlText.match(itemRegex);

    if (itemMatches && itemMatches.length > 0) {
      for (const itemXml of itemMatches.slice(0, maxItems)) {
        const titleMatch = itemXml.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
        const linkMatch = itemXml.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i);
        const pubDateMatch = itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
        const descMatch = itemXml.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i);

        if (titleMatch && linkMatch) {
          const link = wrapFeedLink(stripXmlTags(linkMatch[1]));
          if (link) {
            items.push({
              title: stripXmlTags(titleMatch[1]),
              link,
              pubDate: pubDateMatch ? stripXmlTags(pubDateMatch[1]) : undefined,
              description: descMatch ? stripXmlTags(descMatch[1]).slice(0, 160) : undefined,
            });
          }
        }
      }

      return { items };
    }

    // 2. Check for Atom <entry>
    const entryRegex = /<entry[\s\S]*?<\/entry>/gi;
    const entryMatches = xmlText.match(entryRegex);

    if (entryMatches && entryMatches.length > 0) {
      for (const entryXml of entryMatches.slice(0, maxItems)) {
        const titleMatch = entryXml.match(/<title[\s\S]*?>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
        const linkMatch =
          entryXml.match(/<link[^>]*href=["']([^"']+)["']/i) ||
          entryXml.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i);
        const publishedMatch =
          entryXml.match(/<published>([\s\S]*?)<\/published>/i) ||
          entryXml.match(/<updated>([\s\S]*?)<\/updated>/i);
        const summaryMatch =
          entryXml.match(/<summary[\s\S]*?>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/summary>/i) ||
          entryXml.match(/<content[\s\S]*?>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/content>/i);

        if (titleMatch && linkMatch) {
          const link = wrapFeedLink(stripXmlTags(linkMatch[1]));
          if (link) {
            items.push({
              title: stripXmlTags(titleMatch[1]),
              link,
              pubDate: publishedMatch ? stripXmlTags(publishedMatch[1]) : undefined,
              description: summaryMatch ? stripXmlTags(summaryMatch[1]).slice(0, 160) : undefined,
            });
          }
        }
      }

      return { items };
    }

    return { items: [], error: "No valid RSS or Atom items found in feed" };
  } catch (err: unknown) {
    return { items: [], error: err instanceof Error ? err.message : String(err) };
  }
}

export interface FetchRssFeedOptions {
  validateUrl?: (url: string) => Promise<boolean>;
  maxRedirects?: number;
  maxBytes?: number;
}

async function readLimitedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return response.text();

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      throw new Error(`Feed response exceeded ${maxBytes} bytes`);
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Fetches and parses an RSS feed from a remote URL
 */
export async function fetchRssFeed(
  feedUrl: string,
  maxItems = 5,
  fetchFn = fetch,
  options: FetchRssFeedOptions = {}
): Promise<RssFeedResult> {
  const maxRedirects = options.maxRedirects ?? 3;
  const maxBytes = options.maxBytes ?? 1024 * 1024;
  const redirectStatuses = new Set([301, 302, 303, 307, 308]);
  let currentUrl = feedUrl;

  try {
    for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount++) {
      if (options.validateUrl && !(await options.validateUrl(currentUrl))) {
        return { items: [], error: "Feed URL is not publicly routable" };
      }

      const res = await fetchFn(currentUrl, {
        headers: {
          "User-Agent": "SunShade-RSS-Sync/1.0",
          Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
        next: { revalidate: 300 }, // 5 min ISR cache in Next.js
      });

      if (redirectStatuses.has(res.status)) {
        const location = res.headers.get("location");
        if (!location || redirectCount === maxRedirects) {
          return { items: [], error: "RSS feed redirect limit exceeded" };
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      if (!res.ok) {
        return { items: [], error: `Failed to fetch RSS feed: HTTP ${res.status}` };
      }

      const xml = await readLimitedText(res, maxBytes);
      return parseRssXml(xml, maxItems);
    }

    return { items: [], error: "RSS feed redirect limit exceeded" };
  } catch (err: unknown) {
    return { items: [], error: `Network error fetching RSS: ${err instanceof Error ? err.message : String(err)}` };
  }
}

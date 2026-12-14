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
    let candidate = rawUrl.trim();
    if (candidate.startsWith("//")) candidate = `https:${candidate}`;
    const url = new URL(candidate);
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

function isXmlWhitespace(char: string | undefined): boolean {
  if (!char) return false;
  const code = char.charCodeAt(0);
  return code === 9 || code === 10 || code === 13 || code === 32;
}

function isTagBoundary(char: string | undefined): boolean {
  return char === ">" || char === "/" || isXmlWhitespace(char);
}

function asciiLower(value: string): string {
  return value.replace(/[A-Z]/g, (char) => char.toLowerCase());
}

function extractTaggedBlocks(xmlText: string, tagName: string, maxBlocks: number): string[] {
  const lowerXml = asciiLower(xmlText);
  const openToken = `<${asciiLower(tagName)}`;
  const closeToken = `</${asciiLower(tagName)}>`;
  const blocks: string[] = [];
  let position = 0;

  while (blocks.length < maxBlocks) {
    const openStart = lowerXml.indexOf(openToken, position);
    if (openStart === -1) break;
    if (!isTagBoundary(lowerXml[openStart + openToken.length])) {
      position = openStart + openToken.length;
      continue;
    }

    const openEnd = lowerXml.indexOf(">", openStart);
    if (openEnd === -1) break;
    const closeStart = lowerXml.indexOf(closeToken, openEnd + 1);
    if (closeStart === -1) break;

    const end = closeStart + closeToken.length;
    blocks.push(xmlText.slice(openStart, end));
    position = end;
  }

  return blocks;
}

function unwrapCdata(value: string): string {
  const trimmed = value.trim();
  return trimmed.startsWith("<![CDATA[") && trimmed.endsWith("]]>")
    ? trimmed.slice(9, -3)
    : value;
}

function extractTagText(xmlText: string, tagName: string): string | undefined {
  const lowerXml = asciiLower(xmlText);
  const openToken = `<${asciiLower(tagName)}`;
  const closeToken = `</${asciiLower(tagName)}>`;
  let position = 0;

  while (position < xmlText.length) {
    const openStart = lowerXml.indexOf(openToken, position);
    if (openStart === -1) return undefined;
    if (!isTagBoundary(lowerXml[openStart + openToken.length])) {
      position = openStart + openToken.length;
      continue;
    }

    const openEnd = lowerXml.indexOf(">", openStart);
    if (openEnd === -1) return undefined;
    const closeStart = lowerXml.indexOf(closeToken, openEnd + 1);
    if (closeStart === -1) return undefined;
    return unwrapCdata(xmlText.slice(openEnd + 1, closeStart));
  }

  return undefined;
}

function extractAttribute(tagXml: string, attributeName: string): string | undefined {
  const lowerXml = asciiLower(tagXml);
  const needle = asciiLower(attributeName);
  let position = 0;

  while (position < tagXml.length) {
    const nameStart = lowerXml.indexOf(needle, position);
    if (nameStart === -1) return undefined;
    const before = nameStart > 0 ? lowerXml[nameStart - 1] : " ";
    let cursor = nameStart + needle.length;
    if (!isXmlWhitespace(before) && before !== "/" && before !== "<") {
      position = cursor;
      continue;
    }

    while (isXmlWhitespace(tagXml[cursor])) cursor++;
    if (tagXml[cursor] !== "=") {
      position = cursor;
      continue;
    }
    cursor++;
    while (isXmlWhitespace(tagXml[cursor])) cursor++;
    const quote = tagXml[cursor];
    if (quote !== "\"" && quote !== "'") {
      position = cursor;
      continue;
    }
    const valueEnd = tagXml.indexOf(quote, cursor + 1);
    if (valueEnd === -1) return undefined;
    return tagXml.slice(cursor + 1, valueEnd);
  }

  return undefined;
}

function extractAtomLink(entryXml: string): string | undefined {
  const lowerXml = asciiLower(entryXml);
  let position = 0;

  while (position < entryXml.length) {
    const openStart = lowerXml.indexOf("<link", position);
    if (openStart === -1) break;
    if (!isTagBoundary(lowerXml[openStart + 5])) {
      position = openStart + 5;
      continue;
    }

    const openEnd = lowerXml.indexOf(">", openStart);
    if (openEnd === -1) break;
    const tagXml = entryXml.slice(openStart, openEnd + 1);
    const href = extractAttribute(tagXml, "href");
    const rel = asciiLower(extractAttribute(tagXml, "rel") || "alternate");
    if (href && rel === "alternate") return href;
    position = openEnd + 1;
  }

  return extractTagText(entryXml, "link");
}

function cleanXmlText(value: string | undefined, maxLength = 500): string | undefined {
  if (value === undefined) return undefined;
  const cleaned = stripXmlTags(unwrapCdata(value)).replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, maxLength) : undefined;
}

function cleanXmlUrl(value: string | undefined, maxLength = 2048): string | undefined {
  if (value === undefined) return undefined;
  const cleaned = stripXmlTags(unwrapCdata(value)).replace(/\s+/g, " ").trim();
  return cleaned && cleaned.length <= maxLength ? cleaned : undefined;
}

function isAsciiTagNameChar(char: string | undefined): boolean {
  if (!char) return false;
  const code = char.charCodeAt(0);
  return (
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    char === ":" ||
    char === "_" ||
    char === "-" ||
    char === "."
  );
}

function hasRecognizedFeedDocument(xmlText: string): boolean {
  const lowerXml = asciiLower(xmlText);
  for (let position = 0; position < lowerXml.length; position++) {
    if (lowerXml[position] !== "<") continue;
    const next = lowerXml[position + 1];
    if (!next || next === "/" || next === "?" || next === "!") continue;

    let cursor = position + 1;
    while (isAsciiTagNameChar(lowerXml[cursor])) cursor++;
    if (cursor === position + 1) continue;
    const rawName = lowerXml.slice(position + 1, cursor);
    const localName = rawName.split(":").pop() || rawName;
    if (["rss", "feed", "channel", "rdf"].includes(localName) && isTagBoundary(lowerXml[cursor])) {
      return true;
    }
  }
  return false;
}

/**
 * Parses RSS 2.0 and Atom XML feed content into structured items
 */
export function parseRssXml(xmlText: string, maxItems = 5): RssFeedResult {
  const items: RssFeedItem[] = [];

  try {
    const itemBlocks = extractTaggedBlocks(xmlText, "item", Math.max(1, maxItems) * 10);
    if (itemBlocks.length > 0) {
      for (const itemXml of itemBlocks) {
        if (items.length >= maxItems) break;
        const title = cleanXmlText(extractTagText(itemXml, "title"));
        const rawLink = cleanXmlUrl(extractTagText(itemXml, "link"));
        const link = rawLink ? wrapFeedLink(rawLink) : "";
        if (title && link) {
          items.push({
            title,
            link,
            pubDate: cleanXmlText(extractTagText(itemXml, "pubDate"), 120),
            description: cleanXmlText(extractTagText(itemXml, "description"), 160),
          });
        }
      }

      return { items };
    }

    const entryBlocks = extractTaggedBlocks(xmlText, "entry", Math.max(1, maxItems) * 10);
    if (entryBlocks.length > 0) {
      for (const entryXml of entryBlocks) {
        if (items.length >= maxItems) break;
        const title = cleanXmlText(extractTagText(entryXml, "title"));
        const rawLink = cleanXmlUrl(extractAtomLink(entryXml));
        const link = rawLink ? wrapFeedLink(rawLink) : "";
        if (title && link) {
          items.push({
            title,
            link,
            pubDate:
              cleanXmlText(extractTagText(entryXml, "published"), 120) ||
              cleanXmlText(extractTagText(entryXml, "updated"), 120),
            description:
              cleanXmlText(extractTagText(entryXml, "summary"), 160) ||
              cleanXmlText(extractTagText(entryXml, "content"), 160),
          });
        }
      }

      return { items };
    }

    if (hasRecognizedFeedDocument(xmlText)) {
      return { items: [] };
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

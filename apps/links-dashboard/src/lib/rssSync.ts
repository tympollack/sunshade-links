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

interface XmlTagOpen {
  start: number;
  end: number;
  rawName: string;
  localName: string;
  selfClosing: boolean;
}

interface XmlTagClose {
  start: number;
  end: number;
}

function readAsciiTagName(lowerXml: string, start: number): { rawName: string; localName: string; cursor: number } | null {
  let cursor = start;
  while (isAsciiTagNameChar(lowerXml[cursor])) cursor++;
  if (cursor === start) return null;
  const rawName = lowerXml.slice(start, cursor);
  const localName = rawName.split(":").pop() || rawName;
  if (!isTagBoundary(lowerXml[cursor])) return null;
  return { rawName, localName, cursor };
}

function findTagEnd(lowerXml: string, position: number): number {
  let quote: string | null = null;
  for (let cursor = position; cursor < lowerXml.length; cursor++) {
    const char = lowerXml[cursor];
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === "\"" || char === "'") {
      quote = char;
      continue;
    }
    if (char === ">") return cursor;
  }
  return -1;
}

function isSelfClosingTag(lowerXml: string, end: number): boolean {
  let cursor = end - 1;
  while (isXmlWhitespace(lowerXml[cursor])) cursor--;
  return lowerXml[cursor] === "/";
}

function findOpeningTag(lowerXml: string, localTagName: string, position: number): XmlTagOpen | null {
  const wantedLocalName = asciiLower(localTagName);
  let cursorPosition = position;

  while (cursorPosition < lowerXml.length) {
    const start = lowerXml.indexOf("<", cursorPosition);
    if (start === -1) return null;

    if (lowerXml.startsWith("<!--", start)) {
      const commentEnd = lowerXml.indexOf("-->", start + 4);
      if (commentEnd === -1) return null;
      cursorPosition = commentEnd + 3;
      continue;
    }
    if (lowerXml.startsWith("<![CDATA[", start)) {
      const cdataEnd = lowerXml.indexOf("]]>", start + 9);
      if (cdataEnd === -1) return null;
      cursorPosition = cdataEnd + 3;
      continue;
    }

    const next = lowerXml[start + 1];
    if (!next) return null;
    if (next === "?" || next === "!" || next === "/") {
      const end = findTagEnd(lowerXml, start + 1);
      if (end === -1) return null;
      cursorPosition = end + 1;
      continue;
    }

    const parsed = readAsciiTagName(lowerXml, start + 1);
    if (!parsed) {
      cursorPosition = start + 1;
      continue;
    }
    const end = findTagEnd(lowerXml, parsed.cursor);
    if (end === -1) return null;
    if (parsed.localName === wantedLocalName) {
      return {
        start,
        end,
        rawName: parsed.rawName,
        localName: parsed.localName,
        selfClosing: isSelfClosingTag(lowerXml, end),
      };
    }
    cursorPosition = end + 1;
  }

  return null;
}

function findClosingTag(lowerXml: string, rawName: string, position: number): XmlTagClose | null {
  let cursorPosition = position;

  while (cursorPosition < lowerXml.length) {
    const start = lowerXml.indexOf("</", cursorPosition);
    if (start === -1) return null;
    const parsed = readAsciiTagName(lowerXml, start + 2);
    if (!parsed) {
      cursorPosition = start + 2;
      continue;
    }

    let cursor = parsed.cursor;
    while (isXmlWhitespace(lowerXml[cursor])) cursor++;
    if (lowerXml[cursor] !== ">") {
      cursorPosition = start + 2;
      continue;
    }
    if (parsed.rawName === rawName) {
      return { start, end: cursor + 1 };
    }
    cursorPosition = cursor + 1;
  }

  return null;
}

function extractTaggedBlocks(xmlText: string, tagName: string, maxBlocks: number): string[] {
  const lowerXml = asciiLower(xmlText);
  const blocks: string[] = [];
  let position = 0;

  while (blocks.length < maxBlocks) {
    const openTag = findOpeningTag(lowerXml, tagName, position);
    if (!openTag) break;
    if (openTag.selfClosing) {
      position = openTag.end + 1;
      continue;
    }

    const closeTag = findClosingTag(lowerXml, openTag.rawName, openTag.end + 1);
    if (!closeTag) break;
    blocks.push(xmlText.slice(openTag.start, closeTag.end));
    position = closeTag.end;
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
  let position = 0;

  while (position < xmlText.length) {
    const openTag = findOpeningTag(lowerXml, tagName, position);
    if (!openTag) return undefined;
    if (openTag.selfClosing) {
      position = openTag.end + 1;
      continue;
    }
    const closeTag = findClosingTag(lowerXml, openTag.rawName, openTag.end + 1);
    if (!closeTag) return undefined;
    return unwrapCdata(xmlText.slice(openTag.end + 1, closeTag.start));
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
    const openTag = findOpeningTag(lowerXml, "link", position);
    if (!openTag) break;
    const tagXml = entryXml.slice(openTag.start, openTag.end + 1);
    const href = extractAttribute(tagXml, "href");
    const rel = asciiLower(extractAttribute(tagXml, "rel") || "alternate");
    if (href && rel === "alternate") return href;
    position = openTag.end + 1;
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

function findDocumentRootTag(xmlText: string): XmlTagOpen | null {
  const lowerXml = asciiLower(xmlText);
  let position = 0;

  while (position < lowerXml.length) {
    const start = lowerXml.indexOf("<", position);
    if (start === -1) return null;

    if (lowerXml.startsWith("<?", start)) {
      const end = lowerXml.indexOf("?>", start + 2);
      if (end === -1) return null;
      position = end + 2;
      continue;
    }
    if (lowerXml.startsWith("<!--", start)) {
      const end = lowerXml.indexOf("-->", start + 4);
      if (end === -1) return null;
      position = end + 3;
      continue;
    }
    if (lowerXml.startsWith("<![CDATA[", start) || lowerXml.startsWith("</", start)) return null;
    if (lowerXml.startsWith("<!", start)) {
      const end = findTagEnd(lowerXml, start + 2);
      if (end === -1) return null;
      position = end + 1;
      continue;
    }

    const parsed = readAsciiTagName(lowerXml, start + 1);
    if (!parsed) return null;
    const end = findTagEnd(lowerXml, parsed.cursor);
    if (end === -1) return null;
    return {
      start,
      end,
      rawName: parsed.rawName,
      localName: parsed.localName,
      selfClosing: isSelfClosingTag(lowerXml, end),
    };
  }

  return null;
}

function hasRecognizedFeedDocument(xmlText: string): boolean {
  const rootTag = findDocumentRootTag(xmlText);
  if (!rootTag || !["rss", "feed", "rdf"].includes(rootTag.localName)) return false;
  if (rootTag.selfClosing) return true;
  return findClosingTag(asciiLower(xmlText), rootTag.rawName, rootTag.end + 1) !== null;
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

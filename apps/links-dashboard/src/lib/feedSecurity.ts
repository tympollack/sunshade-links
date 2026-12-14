type DnsFetch = typeof fetch;

function normalizeHost(host: string): string {
  return host.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
}

function parseIpv4(host: string): number[] | null {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return null;
  const parts = host.split(".").map((part) => Number(part));
  return parts.every((part) => part >= 0 && part <= 255) ? parts : null;
}


function parseIpv6(host: string): number[] | null {
  if (host.includes("%")) return null;
  let input = host.toLowerCase();
  const lastSegment = input.split(":").pop() || "";
  if (lastSegment.includes(".")) {
    const ipv4 = parseIpv4(lastSegment);
    if (!ipv4) return null;
    const high = ((ipv4[0] << 8) | ipv4[1]).toString(16);
    const low = ((ipv4[2] << 8) | ipv4[3]).toString(16);
    input = `${input.slice(0, input.length - lastSegment.length)}${high}:${low}`;
  }

  const doubleColonCount = (input.match(/::/g) || []).length;
  if (doubleColonCount > 1) return null;

  let parts: string[];
  if (doubleColonCount === 1) {
    const [left, right] = input.split("::");
    const leftParts = left ? left.split(":") : [];
    const rightParts = right ? right.split(":") : [];
    const missing = 8 - leftParts.length - rightParts.length;
    if (missing < 1) return null;
    parts = [...leftParts, ...Array(missing).fill("0"), ...rightParts];
  } else {
    parts = input.split(":");
  }

  if (parts.length !== 8) return null;
  if (!parts.every((part) => /^[0-9a-f]{1,4}$/.test(part))) return null;
  return parts.map((part) => parseInt(part, 16));
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const host = normalizeHost(ip);
  const ipv4 = parseIpv4(host);
  if (ipv4) {
    const [a, b, c, d] = ipv4;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 192 && b === 0 && c === 0 && (d <= 8 || d === 170 || d === 171)) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224
    );
  }

  if (!host.includes(":")) return false;
  const ipv6 = parseIpv6(host);
  if (!ipv6) return true;

  const isIpv4Mapped = ipv6.slice(0, 5).every((part) => part === 0) && ipv6[5] === 0xffff;
  return (
    ipv6.every((part) => part === 0) ||
    (ipv6.slice(0, 7).every((part) => part === 0) && ipv6[7] === 1) ||
    isIpv4Mapped ||
    ipv6[0] === 0x2002 ||
    (ipv6[0] === 0x0064 && ipv6[1] === 0xff9b) ||
    (ipv6[0] === 0x0100 && ipv6[1] === 0 && ipv6[2] === 0 && ipv6[3] === 0) ||
    (ipv6[0] === 0x2001 && ipv6[1] === 0x0db8) ||
    (ipv6[0] & 0xfe00) === 0xfc00 ||
    (ipv6[0] & 0xffc0) === 0xfe80 ||
    (ipv6[0] & 0xff00) === 0xff00
  );
}

export function hasSafePublicFeedUrlSyntax(value: string): boolean {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    if (url.username || url.password) return false;

    const expectedPort = url.protocol === "https:" ? "443" : "80";
    if (url.port && url.port !== expectedPort) return false;

    const host = normalizeHost(url.hostname);
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.endsWith(".lan") ||
      host.endsWith(".localdomain") ||
      host.endsWith(".home.arpa") ||
      host.endsWith(".corp") ||
      host.endsWith(".intranet") ||
      host.endsWith(".private") ||
      host === "instance-data" ||
      host === "metadata" ||
      host === "metadata.google.internal" ||
      isPrivateOrReservedIp(host)
    ) {
      return false;
    }

    if (!host.includes(".") && !host.includes(":")) return false;
    return true;
  } catch {
    return false;
  }
}

async function resolveDnsIps(hostname: string, type: "A" | "AAAA", fetchFn: DnsFetch): Promise<string[] | null> {
  try {
    const response = await fetchFn(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=${type}`,
      {
        headers: { accept: "application/dns-json" },
        signal: AbortSignal.timeout(2500),
      }
    );
    if (!response.ok) return null;
    const payload = await response.json() as { Answer?: Array<{ type?: number; data?: string }> };
    const wantedType = type === "A" ? 1 : 28;
    return (payload.Answer || [])
      .filter((answer) => answer.type === wantedType && typeof answer.data === "string")
      .map((answer) => normalizeHost(answer.data!));
  } catch {
    return null;
  }
}

export async function isPubliclyRoutableFeedUrl(value: string, fetchFn: DnsFetch = fetch): Promise<boolean> {
  if (!hasSafePublicFeedUrlSyntax(value)) return false;

  const hostname = normalizeHost(new URL(value).hostname);
  if (parseIpv4(hostname) || hostname.includes(":")) return true;

  const [ipv4, ipv6] = await Promise.all([
    resolveDnsIps(hostname, "A", fetchFn),
    resolveDnsIps(hostname, "AAAA", fetchFn),
  ]);
  const ips = [...(ipv4 || []), ...(ipv6 || [])];
  if (ips.length === 0) return false;
  return ips.every((ip) => !isPrivateOrReservedIp(ip));
}

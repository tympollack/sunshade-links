const LINKS_PAGES_HOST = 'sunshade-links.pages.dev';

interface LinksEcosystemOptions {
  /** Build-time canonical edge URL. Pages deployment hashes use this to identify their environment. */
  edgeUrl?: string;
}

function hostnameFromUrl(value?: string): string | null {
  if (!value) return null;
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function isLinksPagesHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return normalized === LINKS_PAGES_HOST || normalized.endsWith(`.${LINKS_PAGES_HOST}`);
}

export function isStagingLinksHostname(hostname: string, options: LinksEcosystemOptions = {}): boolean {
  const normalized = hostname.toLowerCase();
  const configuredEdgeHostname = hostnameFromUrl(options.edgeUrl ?? process.env.NEXT_PUBLIC_LINKS_EDGE_URL);
  // Cloudflare Pages preview deployments include both branch aliases and opaque
  // deployment-hash hostnames. Hashes do not encode the environment, so trust
  // the canonical edge URL compiled into that Pages build when available.
  const environmentHostname = isLinksPagesHostname(normalized) && configuredEdgeHostname
    ? configuredEdgeHostname
    : normalized;
  return environmentHostname.includes('-stag') || environmentHostname.includes('staging');
}

export function linksEcosystemUrlsForHostname(hostname: string, options: LinksEcosystemOptions = {}) {
  const isStaging = isStagingLinksHostname(hostname, options);
  return {
    digitalCanopy: 'https://www.sunshade.icu',
    hub: isStaging ? 'https://hub-stag.sunshade.icu' : 'https://hub.sunshade.icu',
    links: isStaging ? 'https://links-stag.sunshade.icu' : 'https://links.sunshade.icu',
    tracker: isStaging ? 'https://track-stag.sunshade.icu' : 'https://track.sunshade.icu',
    documentation: 'https://docs.sunshade.icu',
  };
}

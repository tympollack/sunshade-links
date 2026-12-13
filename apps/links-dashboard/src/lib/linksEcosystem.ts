export function isStagingLinksHostname(hostname: string): boolean {
  return hostname.includes('-stag') || hostname.includes('staging');
}

export function linksEcosystemUrlsForHostname(hostname: string) {
  const isStaging = isStagingLinksHostname(hostname);
  return {
    digitalCanopy: 'https://www.sunshade.icu',
    hub: isStaging ? 'https://hub-stag.sunshade.icu' : 'https://hub.sunshade.icu',
    links: isStaging ? 'https://links-stag.sunshade.icu' : 'https://links.sunshade.icu',
    tracker: isStaging ? 'https://track-stag.sunshade.icu' : 'https://track.sunshade.icu',
    documentation: 'https://docs.sunshade.icu',
  };
}

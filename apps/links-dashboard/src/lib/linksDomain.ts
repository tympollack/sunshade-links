export const PRODUCTION_LINKS_DOMAIN = "links.sunshade.icu";
export const STAGING_LINKS_DOMAIN = "links-stag.sunshade.icu";

export function resolveLinksDomain(hostname?: string | null): string {
  const host = (hostname || "").toLowerCase();

  if (host === PRODUCTION_LINKS_DOMAIN || host === STAGING_LINKS_DOMAIN || host === "staging-links.sunshade.icu") {
    return host;
  }

  if (
    host === "staging.sunshade-links.pages.dev" ||
    host.includes("-stag") ||
    host.includes("staging")
  ) {
    return STAGING_LINKS_DOMAIN;
  }

  return PRODUCTION_LINKS_DOMAIN;
}

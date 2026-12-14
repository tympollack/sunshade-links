import { describe, expect, it } from "vitest";
import { linksEcosystemUrlsForHostname } from "../lib/linksEcosystem";

function hrefFor(label: string, hostname: string, edgeUrl?: string): string | undefined {
  const urls = linksEcosystemUrlsForHostname(hostname, { edgeUrl });
  const key = {
    "SunShade Hub": "hub",
    "SunShade Links": "links",
    "Public Tracker & Bounties": "tracker",
  }[label];
  return key ? urls[key as keyof typeof urls] : undefined;
}

describe("linksEcosystemLinksForHostname", () => {
  it("uses production ecosystem origins for production hostnames", () => {
    expect(hrefFor("SunShade Hub", "links.sunshade.icu")).toBe("https://hub.sunshade.icu");
    expect(hrefFor("SunShade Links", "sunshade-links.pages.dev")).toBe("https://links.sunshade.icu");
    expect(hrefFor("Public Tracker & Bounties", "links.sunshade.icu")).toBe("https://track.sunshade.icu");
  });

  it("uses staging ecosystem origins for staging hostnames", () => {
    expect(hrefFor("SunShade Hub", "links-stag.sunshade.icu")).toBe("https://hub-stag.sunshade.icu");
    expect(hrefFor("SunShade Links", "staging.sunshade-links.pages.dev")).toBe("https://links-stag.sunshade.icu");
    expect(hrefFor("Public Tracker & Bounties", "staging-links.sunshade.icu")).toBe("https://track-stag.sunshade.icu");
  });

  it("uses the compiled edge URL to identify opaque Pages deployment hashes", () => {
    expect(hrefFor("SunShade Hub", "a1b2c3d4.sunshade-links.pages.dev", "https://links-stag.sunshade.icu")).toBe("https://hub-stag.sunshade.icu");
    expect(hrefFor("SunShade Links", "a1b2c3d4.sunshade-links.pages.dev", "https://links-stag.sunshade.icu")).toBe("https://links-stag.sunshade.icu");
    expect(hrefFor("SunShade Hub", "e5f6a7b8.sunshade-links.pages.dev", "https://links.sunshade.icu")).toBe("https://hub.sunshade.icu");
  });
});

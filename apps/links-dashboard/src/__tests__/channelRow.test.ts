import { describe, it, expect } from "vitest";
import { formatVanityUrl } from "../components/links/ChannelRow";
import { resolveLinksDomain } from "../lib/linksDomain";

describe("formatVanityUrl", () => {
  it("formats direct channel cleanly without subpath", () => {
    expect(formatVanityUrl("launch", "direct")).toBe("https://links.sunshade.icu/launch");
    expect(formatVanityUrl("launch", "")).toBe("https://links.sunshade.icu/launch");
  });

  it("formats specific channels with /channel suffix", () => {
    expect(formatVanityUrl("launch", "bsky")).toBe("https://links.sunshade.icu/launch/bsky");
    expect(formatVanityUrl("launch", "qr")).toBe("https://links.sunshade.icu/launch/qr");
  });

  it("handles custom domain", () => {
    expect(formatVanityUrl("civic-action", "meta", "links.custom.org")).toBe(
      "https://links.custom.org/civic-action/meta"
    );
  });
  it("resolves staging dashboard hosts to the staging vanity domain", () => {
    expect(resolveLinksDomain("links-stag.sunshade.icu")).toBe("links-stag.sunshade.icu");
    expect(resolveLinksDomain("staging-links.sunshade.icu")).toBe("staging-links.sunshade.icu");
    expect(resolveLinksDomain("staging.sunshade-links.pages.dev")).toBe("links-stag.sunshade.icu");
  });

  it("resolves production and unknown hosts to the production vanity domain", () => {
    expect(resolveLinksDomain("links.sunshade.icu")).toBe("links.sunshade.icu");
    expect(resolveLinksDomain("sunshade-links.pages.dev")).toBe("links.sunshade.icu");
    expect(resolveLinksDomain(undefined)).toBe("links.sunshade.icu");
  });
});

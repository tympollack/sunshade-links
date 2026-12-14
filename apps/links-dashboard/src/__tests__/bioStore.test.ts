import { describe, expect, it } from "vitest";
import {
  createEmptyBioProfile,
  isAssetLikeBioUsername,
  isValidBioUsername,
  normalizeBioUsername,
  resolveDisplayAvatarUrl,
  sanitizeAvatarOverride,
  sanitizeBioLinks,
  usernameSeed,
} from "../lib/bioStore";

describe("bio profile pure helpers", () => {
  it("normalizes handles without fabricating a persona", () => {
    expect(normalizeBioUsername("@Tymz")).toBe("tymz");
    expect(normalizeBioUsername(" Creator_Name-01 ")).toBe("creator_name-01");
    expect(normalizeBioUsername("links")).toBe("links");
    expect(isValidBioUsername(normalizeBioUsername("links"))).toBe(false);
    expect(isValidBioUsername(normalizeBioUsername("api"))).toBe(false);
  });

  it("validates public bio usernames and reserved routes", () => {
    expect(isValidBioUsername("creator")).toBe(true);
    expect(isValidBioUsername("creator-name_01")).toBe(true);
    expect(isValidBioUsername("x")).toBe(false);
    expect(isValidBioUsername("bad handle")).toBe(false);
    expect(isValidBioUsername("login")).toBe(false);
    expect(isValidBioUsername("favicon.ico")).toBe(false);
  });

  it("treats dotted root asset names as reserved rather than bio usernames", () => {
    expect(isAssetLikeBioUsername("favicon.ico")).toBe(true);
    expect(isAssetLikeBioUsername("robots.txt")).toBe(true);
    expect(isAssetLikeBioUsername("sunshade-logo.svg")).toBe(true);
    expect(isAssetLikeBioUsername("creator")).toBe(false);
    expect(isAssetLikeBioUsername("@creator")).toBe(false);
  });

  it("creates an empty profile with no hard-coded links, bio, feed, or trust score", () => {
    const profile = createEmptyBioProfile("creator");
    expect(profile).toMatchObject({
      username: "creator",
      displayName: "",
      avatarUrl: "",
      avatarUserId: null,
      studioAvatarUrl: null,
      legacyAvatarUrl: null,
      resolvedAvatarUrl: null,
      links: [],
      socials: {},
    });
    expect(profile.bio).toBe("");
    expect(profile.tagline).toBe("");
    expect(profile.rssFeedUrl).toBe("");
    expect("trustScore" in profile).toBe(false);
  });

  it("rejects the incorrect legacy persona avatars while allowing deliberate avatar providers", () => {
    expect(sanitizeAvatarOverride("https://avatars.githubusercontent.com/u/10200159?v=4")).toBe("");
    expect(sanitizeAvatarOverride("https://api.dicebear.com/9.x/shapes/png?seed=x")).toBe("https://api.dicebear.com/9.x/shapes/png?seed=x");
    expect(sanitizeAvatarOverride("https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&h=200&fit=crop")).toBe("");
    expect(sanitizeAvatarOverride("javascript:alert(1)")).toBe("");
    expect(sanitizeAvatarOverride("https://cdn.example.com/avatar.png")).toBe("https://cdn.example.com/avatar.png");
  });

  it("sanitizes bio links to safe http(s) URLs", () => {
    const links = sanitizeBioLinks([
      { id: "safe", title: "Site", url: "https://example.com", isActive: true },
      { id: "unsafe", title: "Bad", url: "javascript:alert(1)", isActive: true },
      { title: "No id", url: "https://example.org", isActive: false },
    ]);
    expect(links).toHaveLength(2);
    expect(links[0]).toMatchObject({ id: "safe", title: "Site", url: "https://example.com", isActive: true });
    expect(links[1].id).toMatch(/^lnk-/);
    expect(links[1].isActive).toBe(false);
  });

  it("can preserve existing long link content on reads while writes use explicit limits", () => {
    const longTitle = "x".repeat(130);
    const links = sanitizeBioLinks([
      { id: "long", title: longTitle, url: "https://example.com", isActive: true },
    ], { limit: Number.MAX_SAFE_INTEGER, preserveLengths: true });
    expect(links[0].title).toBe(longTitle);
  });

  it("resolves avatars in manual, studio, then legacy order", () => {
    const base = createEmptyBioProfile("creator");
    expect(resolveDisplayAvatarUrl(base)).toBeNull();

    base.legacyAvatarUrl = "https://cdn.example.com/account.png";
    expect(resolveDisplayAvatarUrl(base)).toBe("https://cdn.example.com/account.png");

    base.studioAvatarUrl = "https://cdn.example.com/studio.png";
    expect(resolveDisplayAvatarUrl(base)).toBe("https://cdn.example.com/studio.png");

    base.avatarUrl = "https://cdn.example.com/manual.png";
    expect(resolveDisplayAvatarUrl(base)).toBe("https://cdn.example.com/manual.png");
  });

  it("normalizes username candidates without generating external avatar URLs", () => {
    expect(usernameSeed("creator")).toBe(usernameSeed("creator"));
    expect(usernameSeed("creator")).not.toBe(usernameSeed("other"));
    expect(usernameSeed("creator")).toBe("creator");
    expect(usernameSeed("Creator Name")).toBe("creator-name");
  });
});

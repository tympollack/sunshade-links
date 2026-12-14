import { describe, expect, it } from "vitest";
import {
  DEFAULT_LINKS_PREFERENCES,
  linksPreferencesStorageKey,
  normalizeLinksPreferences,
  parseStoredLinksPreferences,
  parseStoredLinksPreferencesOrNull,
  sanitizeChannelTag,
} from "../lib/linksPreferences";

describe("linksPreferences", () => {
  it("defaults to comfortable density and no default channel tag", () => {
    expect(DEFAULT_LINKS_PREFERENCES).toEqual({ density: "comfortable", defaultChannelTag: "" });
    expect(parseStoredLinksPreferences(null)).toEqual(DEFAULT_LINKS_PREFERENCES);
    expect(parseStoredLinksPreferences("not-json")).toEqual(DEFAULT_LINKS_PREFERENCES);
  });

  it("normalizes unknown persisted values without assuming a single fixed preference set", () => {
    expect(normalizeLinksPreferences({ density: "compact", defaultChannelTag: "News Letter!!" })).toEqual({
      density: "compact",
      defaultChannelTag: "newsletter",
    });
    expect(normalizeLinksPreferences({ density: "unknown", defaultChannelTag: 42 })).toEqual(DEFAULT_LINKS_PREFERENCES);
  });

  it("sanitizes channel tags using the same character contract as the API", () => {
    expect(sanitizeChannelTag(" X-Post_1 ")).toBe("x-post_1");
    expect(sanitizeChannelTag("!!!")).toBe("");
    expect(sanitizeChannelTag(undefined, "fallback")).toBe("fallback");
  });

  it("distinguishes missing or invalid stored preferences for explicit legacy import", () => {
    expect(parseStoredLinksPreferencesOrNull(null)).toBeNull();
    expect(parseStoredLinksPreferencesOrNull("not-json")).toBeNull();
    expect(parseStoredLinksPreferencesOrNull(JSON.stringify("not an object"))).toBeNull();
    expect(parseStoredLinksPreferencesOrNull(JSON.stringify({ density: "compact", defaultChannelTag: "newsletter" }))).toEqual({
      density: "compact",
      defaultChannelTag: "newsletter",
    });
  });

  it("namespaces persisted preferences by authenticated user", () => {
    const alice = linksPreferencesStorageKey("alice-user-id");
    const bob = linksPreferencesStorageKey("bob-user-id");
    expect(alice).not.toBe(bob);
    expect(alice).toContain("alice-user-id");
    expect(bob).toContain("bob-user-id");
  });
});

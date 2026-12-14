import { describe, expect, it } from "vitest";
import {
  DEFAULT_LINKS_PREFERENCES,
  normalizeLinksPreferences,
  parseStoredLinksPreferences,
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
});

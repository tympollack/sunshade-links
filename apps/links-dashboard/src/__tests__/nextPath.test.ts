import { describe, it, expect } from "vitest";
import { sanitizeNextPath } from "../lib/nextPath";

describe("sanitizeNextPath", () => {
  it("allows safe relative dashboard paths and query strings", () => {
    expect(sanitizeNextPath("/links")).toBe("/links");
    expect(sanitizeNextPath("/links/promo?tab=channels")).toBe("/links/promo?tab=channels");
    expect(sanitizeNextPath("/@tymz")).toBe("/@tymz");
  });

  it("rejects cross-origin URLs, protocol-relative paths, backslashes, and control-character bypasses", () => {
    expect(sanitizeNextPath(null)).toBe("/links");
    expect(sanitizeNextPath("")).toBe("/links");
    expect(sanitizeNextPath("https://evil.com/phish")).toBe("/links");
    expect(sanitizeNextPath("//evil.com/phish")).toBe("/links");
    expect(sanitizeNextPath("///evil.com/phish")).toBe("/links");
    expect(sanitizeNextPath("/\\evil.com")).toBe("/links");
    expect(sanitizeNextPath("/\t/evil.com")).toBe("/links");
    expect(sanitizeNextPath("/\n/evil.com")).toBe("/links");
  });
});

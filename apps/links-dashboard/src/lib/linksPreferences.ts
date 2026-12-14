export type LinksDashboardDensity = "comfortable" | "compact";

export interface LinksPreferences {
  density: LinksDashboardDensity;
  defaultChannelTag: string;
}

export const LINKS_PREFERENCES_STORAGE_KEY = "sunshade-links-preferences-v1";

export function linksPreferencesStorageKey(userId: string): string {
  return `${LINKS_PREFERENCES_STORAGE_KEY}:user:${userId}`;
}

export const DEFAULT_LINKS_PREFERENCES: LinksPreferences = {
  density: "comfortable",
  defaultChannelTag: "",
};

export function sanitizeChannelTag(value: unknown, fallback = ""): string {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 50);
  return normalized || fallback;
}

export function normalizeLinksPreferences(value: unknown): LinksPreferences {
  if (!value || typeof value !== "object") return DEFAULT_LINKS_PREFERENCES;
  const raw = value as Record<string, unknown>;
  return {
    density: raw.density === "compact" ? "compact" : "comfortable",
    defaultChannelTag: sanitizeChannelTag(raw.defaultChannelTag, DEFAULT_LINKS_PREFERENCES.defaultChannelTag),
  };
}

export function parseStoredLinksPreferencesOrNull(serialized: string | null): LinksPreferences | null {
  if (!serialized) return null;
  try {
    const parsed = JSON.parse(serialized);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return normalizeLinksPreferences(parsed);
  } catch {
    return null;
  }
}

export function parseStoredLinksPreferences(serialized: string | null): LinksPreferences {
  return parseStoredLinksPreferencesOrNull(serialized) || DEFAULT_LINKS_PREFERENCES;
}

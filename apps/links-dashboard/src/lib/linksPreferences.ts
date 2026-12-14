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

export function parseStoredLinksPreferences(serialized: string | null): LinksPreferences {
  if (!serialized) return DEFAULT_LINKS_PREFERENCES;
  try {
    return normalizeLinksPreferences(JSON.parse(serialized));
  } catch {
    return DEFAULT_LINKS_PREFERENCES;
  }
}

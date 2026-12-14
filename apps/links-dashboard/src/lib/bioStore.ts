export type BioTheme = "slate" | "midnight" | "emerald" | "sunset";

export interface BioLinkItem {
  id: string;
  title: string;
  url: string;
  icon?: string;
  isActive: boolean;
}

export interface BioSocials {
  github?: string;
  twitter?: string;
  bluesky?: string;
  discord?: string;
  email?: string;
  website?: string;
}

export interface BioProfile {
  username: string;
  displayName: string;
  tagline: string;
  bio: string;
  /**
   * Explicit manual avatar override persisted in links.bio_profiles.avatar_url.
   * Blank means resolve the owner's Avatar Studio render by default.
   */
  avatarUrl: string;
  /** Auth user id whose Avatar Studio render represents this bio profile. */
  avatarUserId: string | null;
  /** Latest Avatar Studio render resolved server-side, when available. */
  studioAvatarUrl?: string | null;
  /** Account/profile avatar used only as a legacy fallback when no Studio render exists. */
  legacyAvatarUrl?: string | null;
  /** Server-resolved display URL following manual override -> Studio -> legacy fallback order. */
  resolvedAvatarUrl?: string | null;
  theme: BioTheme;
  socials: BioSocials;
  links: BioLinkItem[];
  rssFeedUrl?: string;
}

export interface BioIdentityDefaults {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
}

export const BIO_THEMES: readonly BioTheme[] = ["slate", "midnight", "emerald", "sunset"];

export const BIO_LIMITS = {
  displayName: 120,
  tagline: 160,
  bio: 1000,
  links: 50,
  linkId: 80,
  linkTitle: 120,
  linkIcon: 40,
} as const;

const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9_-]{1,30}[a-z0-9])$/;
const RESERVED_USERNAMES = new Set([
  "admin",
  "api",
  "auth",
  "bio",
  "dashboard",
  "login",
  "links",
  "profile",
  "root",
  "settings",
  "sunshade",
  "support",
  "www",
]);

const LEGACY_GENERATED_AVATAR_URLS = new Set([
  "https://avatars.githubusercontent.com/u/10200159?v=4",
  "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&h=200&fit=crop",
]);

export function normalizeBioUsername(username: string): string {
  return username.trim().toLowerCase().replace(/^@+/, "");
}

export function usernameSeed(value: string | null | undefined): string {
  const normalized = (value || "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 32);

  if (!normalized) return "";
  if (normalized.length >= 3) return normalized;
  return `${normalized}-u`.slice(0, 32);
}

export function isValidBioUsername(username: string): boolean {
  const clean = normalizeBioUsername(username);
  return USERNAME_PATTERN.test(clean) && !RESERVED_USERNAMES.has(clean);
}

export function isAssetLikeBioUsername(username: string): boolean {
  const cleanUsername = normalizeBioUsername(username);
  return /\.[a-z0-9]+$/i.test(cleanUsername);
}

export function isSafeHttpUrl(value: string | null | undefined): boolean {
  if (!value || typeof value !== "string") return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function sanitizeHttpUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return isSafeHttpUrl(trimmed) ? trimmed : "";
}

export function isLegacyGeneratedAvatarUrl(value: string): boolean {
  return LEGACY_GENERATED_AVATAR_URLS.has(value);
}

export function sanitizeAvatarOverride(value: unknown): string {
  const url = sanitizeHttpUrl(value);
  if (!url || isLegacyGeneratedAvatarUrl(url)) return "";
  return url;
}

export function sanitizeBioLinks(
  value: unknown,
  options: { limit?: number; preserveLengths?: boolean } = {}
): BioLinkItem[] {
  if (!Array.isArray(value)) return [];
  const limit = options.limit ?? BIO_LIMITS.links;
  const titleLength = options.preserveLengths ? Number.MAX_SAFE_INTEGER : BIO_LIMITS.linkTitle;
  const idLength = options.preserveLengths ? Number.MAX_SAFE_INTEGER : BIO_LIMITS.linkId;
  const iconLength = options.preserveLengths ? Number.MAX_SAFE_INTEGER : BIO_LIMITS.linkIcon;
  return value.slice(0, limit).flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const title = typeof row.title === "string" ? row.title.trim().slice(0, titleLength) : "";
    const url = sanitizeHttpUrl(row.url);
    if (!title || !url) return [];
    return [{
      id: typeof row.id === "string" && row.id.trim() ? row.id.trim().slice(0, idLength) : `lnk-${index + 1}`,
      title,
      url,
      icon: typeof row.icon === "string" && row.icon.trim() ? row.icon.trim().slice(0, iconLength) : undefined,
      isActive: row.isActive !== false,
    }];
  });
}

export function sanitizeBioSocials(value: unknown): BioSocials {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const input = value as Record<string, unknown>;
  const socials: BioSocials = {};
  for (const key of ["github", "twitter", "bluesky", "discord", "website"] as const) {
    const url = sanitizeHttpUrl(input[key]);
    if (url) socials[key] = url;
  }
  if (typeof input.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    socials.email = input.email.trim().slice(0, 254);
  }
  return socials;
}

export function normalizeBioTheme(value: unknown): BioTheme {
  return BIO_THEMES.includes(value as BioTheme) ? value as BioTheme : "slate";
}

export function createEmptyBioProfile(username = ""): BioProfile {
  return {
    username: normalizeBioUsername(username),
    displayName: "",
    tagline: "",
    bio: "",
    avatarUrl: "",
    avatarUserId: null,
    studioAvatarUrl: null,
    legacyAvatarUrl: null,
    resolvedAvatarUrl: null,
    theme: "slate",
    socials: {},
    links: [],
    rssFeedUrl: "",
  };
}

export function resolveDisplayAvatarUrl(profile: Pick<BioProfile, "avatarUrl" | "resolvedAvatarUrl" | "studioAvatarUrl" | "legacyAvatarUrl">): string | null {
  return profile.avatarUrl || profile.studioAvatarUrl || profile.legacyAvatarUrl || profile.resolvedAvatarUrl || null;
}

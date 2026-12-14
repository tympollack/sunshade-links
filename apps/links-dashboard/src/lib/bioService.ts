import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthContext } from "./authGuard";
import {
  BioIdentityDefaults,
  BioProfile,
  createEmptyBioProfile,
  isValidBioUsername,
  normalizeBioTheme,
  normalizeBioUsername,
  sanitizeAvatarOverride,
  sanitizeBioLinks,
  sanitizeBioSocials,
  sanitizeHttpUrl,
  usernameSeed,
} from "./bioStore";

export interface BioProfileRow {
  username?: string;
  tenant_id?: string;
  owner_user_id?: string | null;
  display_name?: string | null;
  bio_text?: string | null;
  avatar_url?: string | null;
  theme_config?: Record<string, unknown> | null;
  social_links?: unknown;
  is_published?: boolean;
}

export interface AccountIdentityRow {
  username?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
}

function metadataValue(metadata: unknown, keys: string[]): string {
  if (!metadata || typeof metadata !== "object") return "";
  const record = metadata as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export function mapBioProfileRow(row: BioProfileRow): BioProfile {
  const config = row.theme_config && typeof row.theme_config === "object" && !Array.isArray(row.theme_config)
    ? row.theme_config
    : {};

  return {
    ...createEmptyBioProfile(row.username || ""),
    username: normalizeBioUsername(row.username || ""),
    displayName: typeof row.display_name === "string" ? row.display_name : "",
    tagline: typeof config.tagline === "string" ? config.tagline : "",
    bio: typeof row.bio_text === "string" ? row.bio_text : "",
    avatarUrl: sanitizeAvatarOverride(row.avatar_url),
    avatarUserId: typeof row.owner_user_id === "string" && row.owner_user_id.trim() ? row.owner_user_id : null,
    theme: normalizeBioTheme(config.theme),
    socials: sanitizeBioSocials(config.socials ?? row.social_links),
    links: sanitizeBioLinks(config.links, { limit: Number.MAX_SAFE_INTEGER, preserveLengths: true }),
    rssFeedUrl: sanitizeHttpUrl(config.rssFeedUrl),
  };
}

export async function fetchBioProfileByUsername(
  supabase: SupabaseClient,
  username: string
): Promise<{ row: BioProfileRow | null; error: string | null }> {
  const { data, error } = await supabase
    .schema("links" as any)
    .from("bio_profiles")
    .select("*")
    .eq("username", normalizeBioUsername(username))
    .maybeSingle();

  return { row: (data as BioProfileRow | null) ?? null, error: error?.message ?? null };
}

export async function fetchBioProfileByTenant(
  supabase: SupabaseClient,
  tenantId: string
): Promise<{ row: BioProfileRow | null; error: string | null }> {
  const { data, error } = await supabase
    .schema("links" as any)
    .from("bio_profiles")
    .select("*")
    .eq("tenant_id", tenantId)
    .maybeSingle();

  return { row: (data as BioProfileRow | null) ?? null, error: error?.message ?? null };
}

export async function fetchStudioAvatarUrl(
  supabase: SupabaseClient,
  userId: string | null | undefined
): Promise<string | null> {
  if (!userId) return null;
  const { data, error } = await supabase
    .schema("hub" as any)
    .from("user_avatar_renders")
    .select("render_chip_url, render_profile_url")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) return null;
  const row = data as { render_profile_url?: string | null; render_chip_url?: string | null };
  return sanitizeHttpUrl(row.render_profile_url) || sanitizeHttpUrl(row.render_chip_url) || null;
}

export async function fetchAccountIdentity(
  supabase: SupabaseClient,
  userId: string | null | undefined
): Promise<AccountIdentityRow | null> {
  if (!userId) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("username, display_name, avatar_url")
    .eq("id", userId)
    .maybeSingle();

  const row = error || !data ? null : data as AccountIdentityRow;
  let avatarUrl = sanitizeHttpUrl(row?.avatar_url);

  if (!avatarUrl) {
    try {
      const adminApi = (supabase as unknown as {
        auth?: {
          admin?: {
            getUserById?: (id: string) => Promise<{
              data?: { user?: { user_metadata?: unknown } | null };
              error?: { message?: string } | null;
            }>;
          };
        };
      }).auth?.admin;
      if (adminApi?.getUserById) {
        const { data: authData, error: authError } = await adminApi.getUserById(userId);
        if (!authError) {
          avatarUrl = sanitizeHttpUrl(metadataValue(authData?.user?.user_metadata, ["avatar_url", "picture"]));
        }
      }
    } catch {
      // Account metadata is an optional fallback; the public profile row remains authoritative.
    }
  }

  if (!row && !avatarUrl) return null;
  return {
    username: row?.username ?? null,
    display_name: row?.display_name ?? null,
    avatar_url: avatarUrl || null,
  };
}

export async function hydrateBioProfileAvatar(
  supabase: SupabaseClient,
  profile: BioProfile
): Promise<BioProfile> {
  const manualAvatarUrl = sanitizeAvatarOverride(profile.avatarUrl);
  const [studioAvatarUrl, accountIdentity] = await Promise.all([
    fetchStudioAvatarUrl(supabase, profile.avatarUserId),
    fetchAccountIdentity(supabase, profile.avatarUserId),
  ]);
  const legacyAvatarUrl = sanitizeHttpUrl(accountIdentity?.avatar_url) || null;

  return {
    ...profile,
    avatarUrl: manualAvatarUrl,
    studioAvatarUrl,
    legacyAvatarUrl,
    resolvedAvatarUrl: manualAvatarUrl || studioAvatarUrl || legacyAvatarUrl,
  };
}

function firstValidUsername(candidates: Array<string | null | undefined>, userId: string): string {
  for (const candidate of candidates) {
    const seeded = usernameSeed(candidate);
    if (seeded && isValidBioUsername(seeded)) return seeded;
  }
  return `u${userId.replace(/-/g, "").slice(0, 10)}`;
}

export function deriveIdentityDefaults(
  auth: Pick<AuthContext, "userId" | "email" | "userMetadata">,
  accountIdentity?: AccountIdentityRow | null
): BioIdentityDefaults {
  const metadata = auth.userMetadata || {};
  const email = typeof auth.email === "string" ? auth.email : "";
  const emailLocalPart = email.includes("@") ? email.split("@")[0] : "";

  const username = firstValidUsername([
    accountIdentity?.username,
    metadataValue(metadata, ["username", "handle", "preferred_username"]),
    emailLocalPart,
  ], auth.userId);

  const displayName =
    metadataValue(metadata, ["full_name", "display_name", "name"]) ||
    (typeof accountIdentity?.display_name === "string" ? accountIdentity.display_name.trim() : "") ||
    emailLocalPart ||
    username;

  const avatarUrl =
    sanitizeHttpUrl(accountIdentity?.avatar_url) ||
    sanitizeHttpUrl(metadataValue(metadata, ["avatar_url", "picture"]));

  return {
    userId: auth.userId,
    username,
    displayName,
    avatarUrl,
  };
}

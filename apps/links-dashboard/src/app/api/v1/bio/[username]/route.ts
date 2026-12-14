export const runtime = "edge";

import { NextRequest, NextResponse } from "next/server";
import {
  BioProfile,
  isLegacyGeneratedAvatarUrl,
  isValidBioUsername,
  normalizeBioUsername,
  sanitizeAvatarOverride,
  sanitizeBioLinks,
  sanitizeBioSocials,
  sanitizeHttpUrl,
  normalizeBioTheme,
} from "@/lib/bioStore";
import {
  fetchBioProfileByTenant,
  fetchBioProfileByUsername,
  hydrateBioProfileAvatar,
  mapBioProfileRow,
} from "@/lib/bioService";
import * as authGuard from "@/lib/authGuard";
import { getServiceSupabase } from "@/lib/supabase";

interface RouteContext {
  params: Promise<{ username: string }>;
}

function jsonError(error: string, status: number, details?: Record<string, unknown>) {
  return NextResponse.json({ success: false, error, ...(details ? { details } : {}) }, { status });
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function authenticate(request: NextRequest) {
  try {
    return await authGuard.authenticateRequest(request);
  } catch (err) {
    if (err instanceof authGuard.AuthError) {
      return { error: jsonError(err.message, err.status || 401) };
    }
    return { error: jsonError("Unauthorized", 401) };
  }
}

function validatePayload(body: Partial<BioProfile>): { value?: {
  displayName: string;
  tagline: string;
  bio: string;
  avatarUrl: string;
  theme: ReturnType<typeof normalizeBioTheme>;
  socials: ReturnType<typeof sanitizeBioSocials>;
  links: ReturnType<typeof sanitizeBioLinks>;
  rssFeedUrl: string;
}; error?: NextResponse } {
  const displayName = typeof body.displayName === "string" ? body.displayName.trim().slice(0, 120) : "";
  if (!displayName) {
    return { error: jsonError("Display name is required", 400, { displayName: ["Enter a display name"] }) };
  }

  const rawAvatarUrl = typeof body.avatarUrl === "string" ? body.avatarUrl.trim() : "";
  const avatarUrl = sanitizeAvatarOverride(rawAvatarUrl);
  if (rawAvatarUrl && !avatarUrl) {
    const message = isLegacyGeneratedAvatarUrl(rawAvatarUrl)
      ? "Avatar override cannot use a generated placeholder or legacy demo avatar"
      : "Avatar override must be a valid http(s) image URL";
    return { error: jsonError(message, 400, { avatarUrl: ["Enter a valid http(s) URL or leave blank"] }) };
  }

  const rawFeedUrl = typeof body.rssFeedUrl === "string" ? body.rssFeedUrl.trim() : "";
  const rssFeedUrl = sanitizeHttpUrl(rawFeedUrl);
  if (rawFeedUrl && !rssFeedUrl) {
    return { error: jsonError("RSS feed must be a valid http(s) URL", 400, { rssFeedUrl: ["Enter a valid http(s) URL or leave blank"] }) };
  }

  return {
    value: {
      displayName,
      tagline: typeof body.tagline === "string" ? body.tagline.trim().slice(0, 160) : "",
      bio: typeof body.bio === "string" ? body.bio.trim().slice(0, 1000) : "",
      avatarUrl,
      theme: normalizeBioTheme(body.theme),
      socials: sanitizeBioSocials(body.socials),
      links: sanitizeBioLinks(body.links),
      rssFeedUrl,
    },
  };
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { username: rawUsername } = await context.params;
  const cleanUsername = normalizeBioUsername(decodeURIComponent(rawUsername));
  if (!cleanUsername || !isValidBioUsername(cleanUsername)) {
    return jsonError("Bio profile not found", 404);
  }

  const supabase = getServiceSupabase();
  const { row, error } = await fetchBioProfileByUsername(supabase, cleanUsername);
  if (error) {
    return jsonError("Failed to load bio profile", 500);
  }
  if (!row || row.is_published === false) {
    return jsonError("Bio profile not found", 404);
  }

  const profile = await hydrateBioProfileAvatar(supabase, mapBioProfileRow(row));
  return NextResponse.json({ success: true, data: profile });
}

export async function POST(request: NextRequest, context: RouteContext) {
  const authResult = await authenticate(request);
  if ("error" in authResult) return authResult.error;
  const auth = authResult;

  const { username: rawUsername } = await context.params;
  const cleanUsername = normalizeBioUsername(decodeURIComponent(rawUsername));
  if (!isValidBioUsername(cleanUsername)) {
    return jsonError("Invalid or reserved username handle", 400, {
      username: ["Use 3-32 lowercase letters, numbers, hyphens, or underscores"],
    });
  }

  let body: Partial<BioProfile>;
  try {
    body = (await request.json()) as Partial<BioProfile>;
  } catch {
    return jsonError("Invalid profile body", 400);
  }
  if (!body || typeof body !== "object") {
    return jsonError("Invalid profile body", 400);
  }

  const validated = validatePayload(body);
  if (validated.error) return validated.error;
  const value = validated.value!;

  const supabase = getServiceSupabase();
  const [usernameResult, tenantResult] = await Promise.all([
    fetchBioProfileByUsername(supabase, cleanUsername),
    fetchBioProfileByTenant(supabase, auth.tenantId),
  ]);

  if (usernameResult.error || tenantResult.error) {
    return jsonError("Database error while checking bio profile ownership", 500);
  }

  const usernameRow = usernameResult.row;
  const tenantRow = tenantResult.row;
  const isSystemAdmin = auth.role === "service_role" || auth.tenantId === "00000000-0000-0000-0000-000000000000";

  if (!isSystemAdmin) {
    if (usernameRow?.tenant_id && usernameRow.tenant_id !== auth.tenantId) {
      return jsonError("Forbidden: username is owned by another workspace", 403);
    }
    if (tenantRow?.tenant_id && tenantRow.tenant_id !== auth.tenantId) {
      return jsonError("Forbidden: bio profile is owned by another tenant", 403);
    }
  }

  if (usernameRow?.tenant_id && tenantRow?.tenant_id && usernameRow.tenant_id !== tenantRow.tenant_id) {
    return jsonError("Conflict: username and workspace bio profile are owned by different tenants", 409);
  }

  const existingRow = usernameRow || tenantRow;
  const targetTenantId = isSystemAdmin
    ? existingRow?.tenant_id || auth.tenantId
    : auth.tenantId;
  const ownerUserId = isUuid(auth.userId)
    ? auth.userId
    : existingRow?.owner_user_id || null;


  const upsertPayload = {
    username: cleanUsername,
    tenant_id: targetTenantId,
    owner_user_id: ownerUserId,
    display_name: value.displayName,
    bio_text: value.bio,
    avatar_url: value.avatarUrl || null,
    theme_config: {
      theme: value.theme,
      links: value.links,
      tagline: value.tagline,
      socials: value.socials,
      rssFeedUrl: value.rssFeedUrl,
    },
    is_published: true,
    updated_at: new Date().toISOString(),
  };

  let dbError: { message?: string; code?: string } | null = null;
  try {
    const result = await supabase
      .schema("links" as any)
      .from("bio_profiles")
      .upsert(upsertPayload, { onConflict: "tenant_id" });
    dbError = result.error;
  } catch (error) {
    dbError = { message: error instanceof Error ? error.message : "Failed to persist bio profile" };
  }

  if (dbError) {
    const status = dbError.code === "23505" ? 409 : 500;
    return jsonError(status === 409 ? "Username is already claimed" : dbError.message || "Failed to persist bio profile", status);
  }

  const savedProfile: BioProfile = {
    username: cleanUsername,
    displayName: value.displayName,
    tagline: value.tagline,
    bio: value.bio,
    avatarUrl: value.avatarUrl,
    avatarUserId: ownerUserId,
    theme: value.theme,
    socials: value.socials,
    links: value.links,
    rssFeedUrl: value.rssFeedUrl,
  };

  const hydrated = await hydrateBioProfileAvatar(supabase, savedProfile);
  return NextResponse.json({ success: true, data: hydrated });
}

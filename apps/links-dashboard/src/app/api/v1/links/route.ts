export const runtime = "edge";

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateRequest, AuthError } from "../../../../lib/authGuard";
import { getServiceSupabase } from "../../../../lib/supabase";
import { invalidateLinkKvCache } from "../../../../lib/cacheInvalidation";
import { hashPasswordForStorage } from "../../../../lib/passwords";

const CreateLinkSchema = z.object({
  slug: z
    .string()
    .min(1, "Slug is required")
    .max(100, "Slug too long")
    .regex(/^[a-zA-Z0-9_-]+$/, "Slug can only contain letters, numbers, dashes, and underscores"),
  destination_url: z.string().url("Must be a valid URL").refine((val) => {
    try {
      const u = new URL(val);
      return u.protocol === "http:" || u.protocol === "https:";
    } catch {
      return false;
    }
  }, "Only http and https URLs are allowed"),
  title: z.string().max(255).optional(),
  description: z.string().max(1000).optional(),
  channel_tag: z.string().max(50).regex(/^[a-zA-Z0-9_-]+$/, "Channel can only contain letters, numbers, dashes, and underscores").default("direct"),
  click_limit: z.number().int().positive().nullable().optional(),
  expires_at: z.string().datetime().nullable().optional(),
  is_active: z.boolean().default(true),
  password: z.string().min(8, "Password must be at least 8 characters").max(128).optional(),
});


function destinationsMatch(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  try {
    return new URL(a).href === new URL(b).href;
  } catch {
    return false;
  }
}

function isReservedSlug(slug: string): boolean {
  const normalized = slug.toLowerCase();
  return ["api", "login", "auth", "links", "bio", "profile", "settings", "_next"].includes(normalized) || normalized.startsWith("@");
}

function normalizeOverviewRow(row: any) {
  return {
    ...row,
    id: row.id || row.link_id,
    clicks: Number(row.total_clicks ?? row.clicks ?? 0),
    clicks_24h: Number(row.clicks_24h ?? 0),
    clicks_7d: Number(row.clicks_7d ?? 0),
    clicks_30d: Number(row.clicks_30d ?? 0),
  };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateRequest(request);
    const url = new URL(request.url);

    const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "50", 10), 1), 100);
    const offset = Math.max(parseInt(url.searchParams.get("offset") || "0", 10), 0);
    const search = url.searchParams.get("search");
    const exactSlug = url.searchParams.get("slug");
    const channel = url.searchParams.get("channel");
    const isActiveParam = url.searchParams.get("is_active");

    const supabase = getServiceSupabase();
    let query = supabase
      .schema("links" as any)
      .from("v_link_overview")
      .select("*", { count: "exact" })
      .eq("tenant_id", auth.tenantId)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (exactSlug) {
      query = query.eq("slug", exactSlug);
    } else if (search) {
      query = query.or(`slug.ilike.%${search}%,title.ilike.%${search}%,destination_url.ilike.%${search}%`);
    }

    if (channel) {
      query = query.eq("channel_tag", channel);
    }

    if (isActiveParam !== null && isActiveParam !== undefined) {
      query = query.eq("is_active", isActiveParam === "true");
    }

    const { data, count, error } = await query;

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      data: (data || []).map(normalizeOverviewRow),
      pagination: {
        total: count || 0,
        limit,
        offset,
      },
    });
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return NextResponse.json({ success: false, error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ success: false, error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticateRequest(request);
    if (auth.role !== "admin" && auth.role !== "service_role") {
      return NextResponse.json(
        { success: false, error: "Forbidden: insufficient permissions to create links" },
        { status: 403 }
      );
    }

    const body = await request.json();

    const parseResult = CreateLinkSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          details: parseResult.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const payload = parseResult.data;
    const channelTag = payload.channel_tag || "direct";
    if (isReservedSlug(payload.slug)) {
      return NextResponse.json(
        { success: false, error: `Slug '/${payload.slug}' is reserved for dashboard routing`, details: { slug: ["Choose a non-reserved slug"] } },
        { status: 400 }
      );
    }
    const supabase = getServiceSupabase();

    // Check for unique (slug, channel_tag) tuple across shared platform (BUG_0008, ANALYSIS_0002)
    const { data: existingRows } = await supabase
      .schema("links" as any)
      .from("short_links")
      .select("id, tenant_id")
      .eq("slug", payload.slug)
      .eq("channel_tag", channelTag)
      .limit(1);

    const existing = existingRows && existingRows.length > 0 ? existingRows[0] : null;

    if (existing) {
      if (existing.tenant_id === auth.tenantId) {
        return NextResponse.json(
          { success: false, error: `Channel '${channelTag}' for slug '/${payload.slug}' already exists for this tenant.` },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { success: false, error: `Slug '/${payload.slug}' with channel '${channelTag}' is already reserved or in use.` },
        { status: 409 }
      );
    }

    let inheritedDirect: any = null;
    if (channelTag !== "direct") {
      const { data: directRow, error: directError } = await supabase
        .schema("links" as any)
        .from("short_links")
        .select("id, destination_url, trust_score, trust_flags, is_password_protected")
        .eq("tenant_id", auth.tenantId)
        .eq("slug", payload.slug)
        .eq("channel_tag", "direct")
        .maybeSingle();

      if (directError) {
        return NextResponse.json({ success: false, error: directError.message }, { status: 500 });
      }
      inheritedDirect = directRow;
    }

    const inheritsDestinationTrust = Boolean(
      inheritedDirect && destinationsMatch(inheritedDirect.destination_url, payload.destination_url)
    );

    const insertPayload: Record<string, unknown> = {
      tenant_id: auth.tenantId,
      slug: payload.slug,
      destination_url: payload.destination_url,
      title: payload.title || payload.slug,
      channel_tag: channelTag,
      click_limit: payload.click_limit ?? null,
      expires_at: payload.expires_at ?? null,
      is_active: payload.is_active,
      trust_score: inheritsDestinationTrust ? (inheritedDirect.trust_score ?? 100) : 100,
      trust_flags: inheritsDestinationTrust ? (inheritedDirect.trust_flags ?? {}) : {},
      is_password_protected: Boolean(payload.password || inheritedDirect?.is_password_protected),
    };
    if (payload.description) {
      insertPayload.description = payload.description;
    }

    const { data: created, error } = await supabase
      .schema("links" as any)
      .from("short_links")
      .insert(insertPayload)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    let passwordHash: string | null = null;
    if (payload.password) {
      passwordHash = await hashPasswordForStorage(payload.password);
    } else if (inheritedDirect?.is_password_protected) {
      const { data: directSecret, error: secretLookupError } = await supabase
        .schema("links" as any)
        .from("short_link_secrets")
        .select("password_hash")
        .eq("link_id", inheritedDirect.id)
        .maybeSingle();
      if (secretLookupError) {
        await supabase.schema("links" as any).from("short_links").delete().eq("id", created.id).eq("tenant_id", auth.tenantId);
        return NextResponse.json({ success: false, error: secretLookupError.message }, { status: 500 });
      }
      passwordHash = directSecret?.password_hash || null;
    }

    if (insertPayload.is_password_protected) {
      if (!passwordHash) {
        await supabase.schema("links" as any).from("short_links").delete().eq("id", created.id).eq("tenant_id", auth.tenantId);
        return NextResponse.json({ success: false, error: "Password protection could not be inherited from the direct channel" }, { status: 500 });
      }
      const { error: secretError } = await supabase
        .schema("links" as any)
        .from("short_link_secrets")
        .insert({ link_id: created.id, password_hash: passwordHash });
      if (secretError) {
        await supabase.schema("links" as any).from("short_links").delete().eq("id", created.id).eq("tenant_id", auth.tenantId);
        return NextResponse.json({ success: false, error: secretError.message }, { status: 500 });
      }
    }

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return NextResponse.json({ success: false, error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ success: false, error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await authenticateRequest(request);
    if (auth.role !== "admin" && auth.role !== "service_role") {
      return NextResponse.json(
        { success: false, error: "Forbidden: insufficient permissions to delete links" },
        { status: 403 }
      );
    }

    const slug = new URL(request.url).searchParams.get("slug");
    if (!slug) {
      return NextResponse.json({ success: false, error: "Missing required slug parameter" }, { status: 400 });
    }

    const supabase = getServiceSupabase();
    const { data: rows, error: lookupError } = await supabase
      .schema("links" as any)
      .from("short_links")
      .select("id, slug, channel_tag")
      .eq("slug", slug)
      .eq("tenant_id", auth.tenantId);

    if (lookupError) {
      return NextResponse.json({ success: false, error: lookupError.message }, { status: 500 });
    }
    if (!rows || rows.length === 0) {
      return NextResponse.json({ success: false, error: "Link campaign not found" }, { status: 404 });
    }

    const { error } = await supabase
      .schema("links" as any)
      .from("short_links")
      .delete()
      .eq("slug", slug)
      .eq("tenant_id", auth.tenantId);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    await Promise.all(
      rows.map((row: any) =>
        invalidateLinkKvCache({
          slug: row.slug,
          channelTag: row.channel_tag,
          tenantId: auth.tenantId,
        })
      )
    );

    return NextResponse.json({ success: true, deleted: rows.length });
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      return NextResponse.json({ success: false, error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ success: false, error: "Internal Server Error" }, { status: 500 });
  }
}

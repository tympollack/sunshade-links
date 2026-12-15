import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "../app/api/v1/bio/[username]/route";
import * as authGuard from "@/lib/authGuard";
import * as supabaseLib from "@/lib/supabase";
import * as feedSecurity from "@/lib/feedSecurity";

const USER_ID = "49316320-0000-4000-8000-000000000001";
const TENANT_ID = "49316320-0000-4000-8000-000000000002";
const OTHER_TENANT_ID = "49316320-0000-4000-8000-000000000003";

function postRequest(username: string, body: Record<string, unknown>) {
  return new NextRequest(`http://localhost:3000/api/v1/bio/${username}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

function routeContext(username: string) {
  return { params: Promise.resolve({ username }) };
}

function row(data: Record<string, unknown> | null, error: { message: string; code?: string } | null = null) {
  return { data, error };
}

describe("Bio API Route /api/v1/bio/[username]", () => {
  let mockSupabase: any;

  function queueMaybeSingle(...results: Array<ReturnType<typeof row>>) {
    for (const result of results) {
      mockSupabase.maybeSingle.mockResolvedValueOnce(result);
    }
  }

  function mockMemberAuth(overrides: Partial<authGuard.AuthContext> = {}) {
    vi.spyOn(authGuard, "authenticateRequest").mockResolvedValue({
      tenantId: TENANT_ID,
      userId: USER_ID,
      authType: "jwt",
      role: "member",
      email: "creator@example.com",
      userMetadata: {},
      ...overrides,
    });
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    mockSupabase = {
      schema: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue(row(null)),
      upsert: vi.fn().mockResolvedValue({ data: null, error: null }),
    };
    vi.spyOn(supabaseLib, "getServiceSupabase").mockReturnValue(mockSupabase as any);
    vi.spyOn(feedSecurity, "isPubliclyRoutableFeedUrl").mockResolvedValue(true);
  });

  it("rejects unauthenticated POST requests with 401", async () => {
    vi.spyOn(authGuard, "authenticateRequest").mockRejectedValue(
      new authGuard.AuthError("Missing Authorization or tenant credentials", 401)
    );

    const res = await POST(postRequest("creator", { displayName: "Attacker" }), routeContext("creator"));
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(mockSupabase.upsert).not.toHaveBeenCalled();
  });

  it("rejects edits to a username owned by another tenant", async () => {
    mockMemberAuth();
    queueMaybeSingle(
      row({ username: "creator", tenant_id: OTHER_TENANT_ID }),
      row(null)
    );

    const res = await POST(postRequest("creator", { displayName: "Hostile Takeover" }), routeContext("creator"));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("Forbidden");
    expect(mockSupabase.upsert).not.toHaveBeenCalled();
  });

  it("rejects non-owner tenant admins from modifying another tenant's bio", async () => {
    mockMemberAuth({ tenantId: OTHER_TENANT_ID, role: "admin" });
    queueMaybeSingle(
      row({ username: "creator", tenant_id: TENANT_ID }),
      row(null)
    );

    const res = await POST(postRequest("creator", { displayName: "Hostile Takeover" }), routeContext("creator"));
    expect(res.status).toBe(403);
    expect(mockSupabase.upsert).not.toHaveBeenCalled();
  });

  it("rejects reserved username handles before persistence", async () => {
    mockMemberAuth();
    const res = await POST(postRequest("login", { displayName: "Reserved" }), routeContext("login"));
    expect(res.status).toBe(400);
    expect(mockSupabase.upsert).not.toHaveBeenCalled();
  });

  it("rejects overlong bio text instead of silently truncating it", async () => {
    mockMemberAuth();
    const res = await POST(
      postRequest("creator", { displayName: "Creator", bio: "x".repeat(1001) }),
      routeContext("creator")
    );
    expect(res.status).toBe(400);
    expect(mockSupabase.upsert).not.toHaveBeenCalled();
  });

  it("rejects invalid social URLs instead of silently dropping them", async () => {
    mockMemberAuth();
    const res = await POST(
      postRequest("creator", {
        displayName: "Creator",
        socials: { website: "example.com" },
      }),
      routeContext("creator")
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.details["socials.website"]).toBeTruthy();
    expect(mockSupabase.upsert).not.toHaveBeenCalled();
  });

  it("rejects more than 50 bio links instead of silently dropping cards", async () => {
    mockMemberAuth();
    const links = Array.from({ length: 51 }, (_, index) => ({
      id: `link-${index}`,
      title: `Link ${index}`,
      url: "https://example.com",
      isActive: true,
    }));
    const res = await POST(
      postRequest("creator", { displayName: "Creator", links }),
      routeContext("creator")
    );
    expect(res.status).toBe(400);
    expect(mockSupabase.upsert).not.toHaveBeenCalled();
  });

  it("rejects non-public RSS feed URLs before persistence", async () => {
    mockMemberAuth();
    const res = await POST(
      postRequest("creator", { displayName: "Creator", rssFeedUrl: "http://127.0.0.1/rss" }),
      routeContext("creator")
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.details.rssFeedUrl).toBeTruthy();
    expect(mockSupabase.upsert).not.toHaveBeenCalled();
  });

  it("rejects RSS feed hostnames resolving to non-public addresses", async () => {
    mockMemberAuth();
    vi.spyOn(feedSecurity, "isPubliclyRoutableFeedUrl").mockResolvedValue(false);
    queueMaybeSingle(row(null), row(null));

    const res = await POST(
      postRequest("creator", { displayName: "Creator", rssFeedUrl: "https://feed.example.com/rss" }),
      routeContext("creator")
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.details.rssFeedUrl).toBeTruthy();
    expect(mockSupabase.upsert).not.toHaveBeenCalled();
  });

  it("rejects unsafe manual avatar override URLs", async () => {
    mockMemberAuth();
    const res = await POST(
      postRequest("creator", { displayName: "Creator", avatarUrl: "javascript:alert(1)" }),
      routeContext("creator")
    );
    expect(res.status).toBe(400);
    expect(mockSupabase.upsert).not.toHaveBeenCalled();
  });

  it("persists tenant-owned profiles with owner binding and no trust-score fabrication", async () => {
    mockMemberAuth();
    queueMaybeSingle(row(null), row(null), row(null), row(null));

    const res = await POST(
      postRequest("creator", {
        displayName: "Creator Updated",
        bio: "Real bio",
        tagline: "Real tagline",
        theme: "emerald",
        rssFeedUrl: "https://example.com/rss",
        links: [{ id: "one", title: "Site", url: "https://example.com", isActive: true }],
      }),
      routeContext("creator")
    );

    expect(res.status).toBe(200);
    expect(mockSupabase.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "creator",
        tenant_id: TENANT_ID,
        owner_user_id: USER_ID,
        display_name: "Creator Updated",
        theme_config: expect.objectContaining({
          tagline: "Real tagline",
          rssFeedUrl: "https://example.com/rss",
          theme: "emerald",
        }),
      }),
      { onConflict: "tenant_id" }
    );
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.username).toBe("creator");
    expect(json.data.avatarUserId).toBe(USER_ID);
    expect("trustScore" in json.data).toBe(false);
  });

  it("binds the avatar owner to the authenticated editor rather than preserving another user", async () => {
    mockMemberAuth();
    queueMaybeSingle(
      row({ username: "creator", tenant_id: TENANT_ID, owner_user_id: "49316320-0000-4000-8000-000000000099" }),
      row(null),
      row(null),
      row(null)
    );

    const res = await POST(postRequest("creator", { displayName: "Creator" }), routeContext("creator"));
    expect(res.status).toBe(200);
    expect(mockSupabase.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ owner_user_id: USER_ID }),
      { onConflict: "tenant_id" }
    );
  });

  it("rejects the incorrect legacy GitHub avatar instead of persisting it", async () => {
    mockMemberAuth();

    const res = await POST(
      postRequest("creator", {
        displayName: "Creator",
        avatarUrl: "https://avatars.githubusercontent.com/u/10200159?v=4",
      }),
      routeContext("creator")
    );

    expect(res.status).toBe(400);
    expect(mockSupabase.upsert).not.toHaveBeenCalled();
    const json = await res.json();
    expect(json.error).toContain("generated placeholder");
  });

  it("allows service_role edits to an existing tenant bio even when the system tenant has its own bio", async () => {
    vi.spyOn(authGuard, "authenticateRequest").mockResolvedValue({
      tenantId: "00000000-0000-0000-0000-000000000000",
      userId: "usr_system",
      authType: "api_key",
      role: "service_role",
    });
    queueMaybeSingle(
      row({ username: "creator", tenant_id: TENANT_ID, owner_user_id: USER_ID }),
      row({ username: "platform", tenant_id: "00000000-0000-0000-0000-000000000000" }),
      row(null),
      row(null)
    );

    const res = await POST(postRequest("creator", { displayName: "Admin Override" }), routeContext("creator"));
    expect(res.status).toBe(200);
    expect(mockSupabase.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ tenant_id: TENANT_ID }),
      { onConflict: "tenant_id" }
    );
  });

  it("returns 500 when database persistence fails or throws", async () => {
    mockMemberAuth();
    queueMaybeSingle(row(null), row(null));
    mockSupabase.upsert.mockRejectedValueOnce(new Error("Supabase timeout"));

    const res = await POST(postRequest("creator", { displayName: "Creator" }), routeContext("creator"));
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error).toContain("Supabase timeout");
  });

  it("allows service_role to modify any bio profile", async () => {
    vi.spyOn(authGuard, "authenticateRequest").mockResolvedValue({
      tenantId: "00000000-0000-0000-0000-000000000000",
      userId: "usr_system",
      authType: "api_key",
      role: "service_role",
    });
    queueMaybeSingle(row(null), row(null), row(null), row(null));

    const res = await POST(postRequest("creator", { displayName: "Admin Override" }), routeContext("creator"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
  });

  it("returns a hydrated bio profile on GET with Studio avatar precedence", async () => {
    queueMaybeSingle(
      row({
        username: "creator",
        tenant_id: TENANT_ID,
        owner_user_id: USER_ID,
        display_name: "Creator from DB",
        bio_text: "DB Bio",
        avatar_url: null,
        theme_config: { theme: "emerald", links: [] },
      }),
      row({ render_profile_url: "https://cdn.example.com/studio.png", render_chip_url: "https://cdn.example.com/chip.png" }),
      row({ username: "creator", display_name: "Creator", avatar_url: "https://cdn.example.com/account.png" })
    );

    const req = new NextRequest("http://localhost:3000/api/v1/bio/creator");
    const res = await GET(req, routeContext("creator"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.displayName).toBe("Creator from DB");
    expect(json.data.studioAvatarUrl).toBe("https://cdn.example.com/studio.png");
    expect(json.data.legacyAvatarUrl).toBe("https://cdn.example.com/account.png");
    expect(json.data.resolvedAvatarUrl).toBe("https://cdn.example.com/studio.png");
    expect("trustScore" in json.data).toBe(false);
  });

  it("uses a manual avatar override before Studio and account fallbacks on GET", async () => {
    queueMaybeSingle(
      row({
        username: "creator",
        tenant_id: TENANT_ID,
        owner_user_id: USER_ID,
        display_name: "Creator from DB",
        avatar_url: "https://cdn.example.com/manual.png",
        theme_config: { theme: "slate", links: [] },
      }),
      row({ render_profile_url: "https://cdn.example.com/studio.png" }),
      row({ avatar_url: "https://cdn.example.com/account.png" })
    );

    const req = new NextRequest("http://localhost:3000/api/v1/bio/creator");
    const res = await GET(req, routeContext("creator"));
    const json = await res.json();
    expect(json.data.resolvedAvatarUrl).toBe("https://cdn.example.com/manual.png");
  });

  it("returns 404 for missing or unpublished profiles", async () => {
    queueMaybeSingle(row(null));
    const req = new NextRequest("http://localhost:3000/api/v1/bio/missing");
    const res = await GET(req, routeContext("missing"));
    expect(res.status).toBe(404);
  });
});

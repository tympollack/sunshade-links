import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../app/api/v1/bio/me/route";
import * as authGuard from "@/lib/authGuard";
import * as supabaseLib from "@/lib/supabase";

const USER_ID = "49316320-0000-4000-8000-000000000011";
const TENANT_ID = "49316320-0000-4000-8000-000000000012";

function row(data: Record<string, unknown> | null, error: { message: string } | null = null) {
  return { data, error };
}

describe("Bio API Route /api/v1/bio/me", () => {
  let mockSupabase: any;

  function queueMaybeSingle(...results: Array<ReturnType<typeof row>>) {
    for (const result of results) {
      mockSupabase.maybeSingle.mockResolvedValueOnce(result);
    }
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    mockSupabase = {
      schema: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue(row(null)),
    };
    vi.spyOn(supabaseLib, "getServiceSupabase").mockReturnValue(mockSupabase as any);
  });

  it("rejects unauthenticated requests", async () => {
    vi.spyOn(authGuard, "authenticateRequest").mockRejectedValue(
      new authGuard.AuthError("Missing credentials", 401)
    );

    const res = await GET(new NextRequest("http://localhost:3000/api/v1/bio/me"));
    expect(res.status).toBe(401);
  });

  it("returns authenticated identity defaults without fabricating a profile", async () => {
    vi.spyOn(authGuard, "authenticateRequest").mockResolvedValue({
      tenantId: TENANT_ID,
      userId: USER_ID,
      authType: "jwt",
      role: "member",
      email: "tymz@example.com",
      userMetadata: {
        full_name: "Tymz Pollack",
      },
    });
    queueMaybeSingle(
      row(null),
      row({ username: "tymz", display_name: "Tymz Account", avatar_url: "https://cdn.example.com/account.png" })
    );

    const res = await GET(new NextRequest("http://localhost:3000/api/v1/bio/me"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.profile).toBeNull();
    expect(json.data.isPublished).toBe(false);
    expect(json.data.identity).toMatchObject({
      userId: USER_ID,
      username: "tymz",
      displayName: "Tymz Pollack",
      avatarUrl: "https://cdn.example.com/account.png",
    });
  });

  it("hydrates an existing tenant profile and binds a missing avatar owner to the authenticated user", async () => {
    vi.spyOn(authGuard, "authenticateRequest").mockResolvedValue({
      tenantId: TENANT_ID,
      userId: USER_ID,
      authType: "jwt",
      role: "member",
      email: "creator@example.com",
      userMetadata: {},
    });
    queueMaybeSingle(
      row({
        username: "creator",
        tenant_id: TENANT_ID,
        owner_user_id: null,
        display_name: "Creator",
        bio_text: "Real persisted bio",
        avatar_url: null,
        theme_config: { theme: "slate", links: [] },
        is_published: true,
      }),
      row({ username: "creator", display_name: "Creator", avatar_url: "https://cdn.example.com/account.png" }),
      row({ render_profile_url: "https://cdn.example.com/studio.png", render_chip_url: null }),
      row({ username: "creator", display_name: "Creator", avatar_url: "https://cdn.example.com/account.png" })
    );

    const res = await GET(new NextRequest("http://localhost:3000/api/v1/bio/me"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.isPublished).toBe(true);
    expect(json.data.profile).toMatchObject({
      username: "creator",
      displayName: "Creator",
      avatarUserId: USER_ID,
      studioAvatarUrl: "https://cdn.example.com/studio.png",
      legacyAvatarUrl: "https://cdn.example.com/account.png",
      resolvedAvatarUrl: "https://cdn.example.com/studio.png",
    });
    expect("trustScore" in json.data.profile).toBe(false);
  });

  it("uses trusted auth metadata as the account avatar fallback when the profile row has none", async () => {
    vi.spyOn(authGuard, "authenticateRequest").mockResolvedValue({
      tenantId: TENANT_ID,
      userId: USER_ID,
      authType: "jwt",
      role: "member",
      email: "creator@example.com",
      userMetadata: {},
    });
    mockSupabase.auth = {
      admin: {
        getUserById: vi.fn().mockResolvedValue({
          data: { user: { user_metadata: { picture: "https://cdn.example.com/provider.png" } } },
          error: null,
        }),
      },
    };
    queueMaybeSingle(
      row({
        username: "creator",
        tenant_id: TENANT_ID,
        owner_user_id: USER_ID,
        display_name: "Creator",
        avatar_url: null,
        theme_config: { theme: "slate", links: [] },
      }),
      row({ username: "creator", display_name: "Creator", avatar_url: null }),
      row(null),
      row({ username: "creator", display_name: "Creator", avatar_url: null })
    );

    const res = await GET(new NextRequest("http://localhost:3000/api/v1/bio/me"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.profile.legacyAvatarUrl).toBe("https://cdn.example.com/provider.png");
    expect(json.data.profile.resolvedAvatarUrl).toBe("https://cdn.example.com/provider.png");
  });

});

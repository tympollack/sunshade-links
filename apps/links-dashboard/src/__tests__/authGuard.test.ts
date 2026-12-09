import { describe, it, expect, vi, beforeEach } from "vitest";
import { timingSafeCompare, authenticateRequest, AuthError } from "../lib/authGuard";

describe("timingSafeCompare", () => {
  it("returns true for identical strings", () => {
    expect(timingSafeCompare("secret-token-123", "secret-token-123")).toBe(true);
    expect(timingSafeCompare("", "")).toBe(true);
  });

  it("returns false for different lengths or values", () => {
    expect(timingSafeCompare("short", "longer-string")).toBe(false);
    expect(timingSafeCompare("secret-1", "secret-2")).toBe(false);
  });
});

describe("authenticateRequest", () => {
  beforeEach(() => {
    delete process.env.DEV_AUTH_BYPASS_KEY;
    delete process.env.SUNSHADE_API_KEY;
    delete process.env.MASTER_API_KEY;
    delete process.env.LINKS_API_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project-ref.supabase.co";
  });

  it("throws AuthError on missing authorization and cookie", async () => {
    const req = new Request("https://links.sunshade.icu/api/v1/links");
    await expect(authenticateRequest(req)).rejects.toThrow(AuthError);
  });

  it("throws AuthError on malformed Authorization header", async () => {
    const req = new Request("https://links.sunshade.icu/api/v1/links", {
      headers: { Authorization: "Basic invalid_scheme" },
    });
    await expect(authenticateRequest(req)).rejects.toThrow("Malformed Authorization header");
  });

  it("authenticates successfully with DEV_AUTH_BYPASS_KEY", async () => {
    process.env.DEV_AUTH_BYPASS_KEY = "test-dev-secret";
    const req = new Request("https://links.sunshade.icu/api/v1/links", {
      headers: { Authorization: "Bearer test-dev-secret" },
    });

    const auth = await authenticateRequest(req);
    expect(auth.tenantId).toBe("ten_dev");
    expect(auth.role).toBe("admin");
    expect(auth.authType).toBe("dev");
  });

  it("authenticates master API key timing-safely", async () => {
    process.env.SUNSHADE_API_KEY = "tk_live_master_999";
    const req = new Request("https://links.sunshade.icu/api/v1/links", {
      headers: { Authorization: "Bearer tk_live_master_999" },
    });

    const auth = await authenticateRequest(req);
    expect(auth.tenantId).toBe("00000000-0000-0000-0000-000000000000");
    expect(auth.role).toBe("service_role");
    expect(auth.authType).toBe("api_key");
  });


  it("authenticates an unprefixed MASTER_API_KEY before JWT fallback", async () => {
    process.env.MASTER_API_KEY = "opaque-master-secret-without-prefix";
    const req = new Request("https://links.sunshade.icu/api/v1/links", {
      headers: { Authorization: "Bearer opaque-master-secret-without-prefix" },
    });

    const auth = await authenticateRequest(req);
    expect(auth.tenantId).toBe("00000000-0000-0000-0000-000000000000");
    expect(auth.role).toBe("service_role");
    expect(auth.authType).toBe("api_key");
  });

  it("authenticates tenant API keys by SHA-256 hash without reading plaintext keys", async () => {
    const key = "tk_live_tenant_secret";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    const expectedHash = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const eq = vi.fn().mockReturnThis();
    const single = vi.fn().mockResolvedValue({
      data: { id: "2f43f927-7791-4d82-a8ba-3f4f7b93c4fd", slug: "pym-energy" },
      error: null,
    });
    const query = {
      schema: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      eq,
      single,
    };
    eq.mockImplementation(() => query);
    Object.assign(query, { single });
    query.select.mockImplementation(() => query);
    query.eq = eq;
    query.single = single;
    const supabaseModule = await import("../lib/supabase");
    vi.spyOn(supabaseModule, "getServiceSupabase").mockReturnValue(query as any);

    const req = new Request("https://links.sunshade.icu/api/v1/links", {
      headers: { Authorization: `Bearer ${key}` },
    });

    const auth = await authenticateRequest(req);
    expect(auth.tenantId).toBe("2f43f927-7791-4d82-a8ba-3f4f7b93c4fd");
    expect(auth.role).toBe("admin");
    expect(eq).toHaveBeenCalledWith("api_key_hash", expectedHash);
    expect(eq).not.toHaveBeenCalledWith("api_key", key);
  });

  it("respects member API key restriction in tenant metadata and rejects soft-deleted tenants", async () => {
    const supabaseModule = await import("../lib/supabase");

    const buildQuery = (data: Record<string, unknown>) => {
      const query: any = {
        schema: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data, error: null }),
      };
      return query;
    };

    vi.spyOn(supabaseModule, "getServiceSupabase").mockReturnValueOnce(
      buildQuery({
        id: "2f43f927-7791-4d82-a8ba-3f4f7b93c4fd",
        slug: "pym-energy",
        metadata: { api_key_role: "member" },
        deleted_at: null,
      })
    );

    const memberAuth = await authenticateRequest(
      new Request("https://links.sunshade.icu/api/v1/links", {
        headers: { Authorization: "Bearer tk_live_member_scoped" },
      })
    );
    expect(memberAuth.role).toBe("member");

    vi.spyOn(supabaseModule, "getServiceSupabase").mockReturnValueOnce(
      buildQuery({
        id: "2f43f927-7791-4d82-a8ba-3f4f7b93c4fd",
        slug: "pym-energy",
        metadata: {},
        deleted_at: "2026-12-01T00:00:00Z",
      })
    );

    await expect(
      authenticateRequest(
        new Request("https://links.sunshade.icu/api/v1/links", {
          headers: { Authorization: "Bearer tk_live_deleted_tenant" },
        })
      )
    ).rejects.toThrow(AuthError);
  });

  it("extracts JWTs from Supabase base64url-encoded session cookies", async () => {
    const accessToken = "header.payload.signature";
    const getUser = vi.fn().mockResolvedValue({
      data: {
        user: {
          id: "usr_cookie_session",
          app_metadata: {},
          user_metadata: {},
        },
      },
      error: null,
    });
    const supabaseModule = await import("../lib/supabase");
    vi.spyOn(supabaseModule, "getServiceSupabase").mockReturnValue({
      auth: { getUser },
    } as any);

    const sessionValue = JSON.stringify({
      access_token: accessToken,
      refresh_token: "refresh-token",
      token_type: "bearer",
    });
    const encoded = `base64-${Buffer.from(sessionValue, "utf8").toString("base64url")}`;
    const req = new Request("https://links.sunshade.icu/api/v1/links", {
      headers: { cookie: `sb-project-ref-auth-token=${encoded}` },
    });

    const auth = await authenticateRequest(req);
    expect(auth.userId).toBe("usr_cookie_session");
    expect(getUser).toHaveBeenCalledWith(accessToken);
  });

  it("reassembles chunked Supabase base64url session cookies before extracting JWTs", async () => {
    const accessToken = "chunked.header.signature";
    const getUser = vi.fn().mockResolvedValue({
      data: {
        user: {
          id: "usr_chunked_cookie",
          app_metadata: {},
          user_metadata: {},
        },
      },
      error: null,
    });
    const supabaseModule = await import("../lib/supabase");
    vi.spyOn(supabaseModule, "getServiceSupabase").mockReturnValue({
      auth: { getUser },
    } as any);

    const sessionValue = JSON.stringify({
      access_token: accessToken,
      refresh_token: "refresh-token",
      token_type: "bearer",
    });
    const encoded = `base64-${Buffer.from(sessionValue, "utf8").toString("base64url")}`;
    const midpoint = Math.ceil(encoded.length / 2);
    const req = new Request("https://links.sunshade.icu/api/v1/links", {
      headers: {
        cookie: `sb-project-ref-auth-token.0=${encoded.slice(0, midpoint)}; sb-project-ref-auth-token.1=${encoded.slice(midpoint)}`,
      },
    });

    const auth = await authenticateRequest(req);
    expect(auth.userId).toBe("usr_chunked_cookie");
    expect(getUser).toHaveBeenCalledWith(accessToken);
  });

  it("ignores foreign Supabase project cookies when selecting the session token", async () => {
    const accessToken = "production.header.signature";
    const getUser = vi.fn().mockResolvedValue({
      data: {
        user: {
          id: "usr_production_cookie",
          app_metadata: {},
          user_metadata: {},
        },
      },
      error: null,
    });
    const supabaseModule = await import("../lib/supabase");
    vi.spyOn(supabaseModule, "getServiceSupabase").mockReturnValue({
      auth: { getUser },
    } as any);

    const encodeSession = (token: string) =>
      `base64-${Buffer.from(JSON.stringify({ access_token: token, refresh_token: "refresh" }), "utf8").toString("base64url")}`;
    const req = new Request("https://links.sunshade.icu/api/v1/links", {
      headers: {
        cookie: `sb-staging-ref-auth-token=${encodeSession("staging.header.signature")}; sb-project-ref-auth-token=${encodeSession(accessToken)}`,
      },
    });

    const auth = await authenticateRequest(req);
    expect(auth.userId).toBe("usr_production_cookie");
    expect(getUser).toHaveBeenCalledWith(accessToken);
  });

  it("never trusts client-supplied user_metadata for tenantId", async () => {
    const supabaseModule = await import("../lib/supabase");
    vi.spyOn(supabaseModule, "getServiceSupabase").mockReturnValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: "usr_legit_user",
              app_metadata: {}, // no tenant_id here
              user_metadata: { tenant_id: "ten_hacked_victim" },
            },
          },
          error: null,
        }),
      },
    } as any);

    const req = new Request("https://links.sunshade.icu/api/v1/links", {
      headers: { Authorization: "Bearer valid_jwt_token" },
    });

    const auth = await authenticateRequest(req);
    expect(auth.tenantId).not.toBe("ten_hacked_victim");
    expect(auth.tenantId).toBe("usr_legit_user");
  });
});

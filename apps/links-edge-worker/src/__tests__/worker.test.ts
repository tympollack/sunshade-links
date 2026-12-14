import { describe, it, expect, vi, beforeEach } from "vitest";
import worker, { ClickCounter, Env, CachedLinkRecord, isReservedDashboardRoute } from "../index";

describe("Worker Fetch Handler", () => {
  let mockEnv: Env;
  let mockCtx: ExecutionContext;

  beforeEach(() => {
    mockEnv = {
      LINKS_KV: {
        get: vi.fn(),
        put: vi.fn(),
        delete: vi.fn(),
        list: vi.fn(),
      } as any,
      TELEMETRY_QUEUE: {
        send: vi.fn().mockResolvedValue(undefined),
      } as any,
      RATE_LIMITER: {
        limit: vi.fn().mockResolvedValue({ success: true }),
      } as any,
      SUPABASE_URL: "https://mock.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "mock-key",
    };

    mockCtx = {
      waitUntil: vi.fn(),
      passThroughOnException: vi.fn(),
    } as any;
  });

  it("handles health check endpoint /_health", async () => {
    const req = new Request("https://links.sunshade.icu/_health");
    const res = await worker.fetch(req, mockEnv, mockCtx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; service: string };
    expect(body.status).toBe("healthy");
    expect(body.service).toBe("links-edge-worker");
  });

  it("proxies public static assets to the dashboard instead of resolving them as slugs", async () => {
    mockEnv.DASHBOARD_ORIGIN = "https://sunshade-links-dashboard.pages.dev";
    const originalFetch = global.fetch;
    const fetchSpy = vi.fn().mockImplementation((input: Request | string | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/sunshade-logo.svg")) {
        return Promise.resolve(new Response("<svg></svg>", {
          status: 200,
          headers: { "content-type": "image/svg+xml" },
        }));
      }
      if (url.endsWith("/favicon.ico")) {
        return Promise.resolve(new Response("icon", {
          status: 200,
          headers: { "content-type": "image/x-icon" },
        }));
      }
      return Promise.resolve(new Response("not found", { status: 404 }));
    });
    global.fetch = fetchSpy;

    try {
      const logoRes = await worker.fetch(
        new Request("https://links.sunshade.icu/sunshade-logo.svg"),
        mockEnv,
        mockCtx
      );
      expect(logoRes.status).toBe(200);
      expect(logoRes.headers.get("content-type")).toContain("image/svg+xml");
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ url: "https://sunshade-links-dashboard.pages.dev/sunshade-logo.svg" })
      );

      const iconRes = await worker.fetch(
        new Request("https://links.sunshade.icu/favicon.ico"),
        mockEnv,
        mockCtx
      );
      expect(iconRes.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ url: "https://sunshade-links-dashboard.pages.dev/favicon.ico" })
      );
      expect(mockEnv.LINKS_KV.get).not.toHaveBeenCalled();
    } finally {
      global.fetch = originalFetch;
    }
  });


  it("classifies exact dashboard segments without capturing lookalike shortlink slugs", () => {
    expect(isReservedDashboardRoute("/links/account/profile")).toBe(true);
    expect(isReservedDashboardRoute("/links/account/settings")).toBe(true);
    expect(isReservedDashboardRoute("/links/launch")).toBe(true);
    expect(isReservedDashboardRoute("/auth/callback")).toBe(true);
    expect(isReservedDashboardRoute("/sunshade-logo.svg")).toBe(true);
    expect(isReservedDashboardRoute("/author-guide")).toBe(false);
    expect(isReservedDashboardRoute("/profile")).toBe(false);
    expect(isReservedDashboardRoute("/settings")).toBe(false);
    expect(isReservedDashboardRoute("/profiled-campaign")).toBe(false);
    expect(isReservedDashboardRoute("/settings-launch")).toBe(false);
    expect(isReservedDashboardRoute("/launch/email.v2")).toBe(false);
  });


  it("resolves legacy dotted channel tags instead of proxying them as assets", async () => {
    const cachedRecord: CachedLinkRecord = {
      id: "lnk_dotted_channel",
      tenant_id: "ten_456",
      slug: "launch",
      channel_tag: "email.v2",
      destination_url: "https://example.com/newsletter-v2",
      is_active: true,
      trust_score: 95,
    };
    (mockEnv.LINKS_KV.get as any).mockResolvedValue(cachedRecord);

    const res = await worker.fetch(
      new Request("https://links.sunshade.icu/launch/email.v2"),
      mockEnv,
      mockCtx
    );

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://example.com/newsletter-v2?channel=email.v2");
    expect(mockEnv.LINKS_KV.get).toHaveBeenCalledWith("slug:links.sunshade.icu:launch:email.v2", { type: "json" });
  });

  it("enforces rate limit and responds with 429", async () => {
    mockEnv.RATE_LIMITER = {
      limit: vi.fn().mockResolvedValue({ success: false }),
    } as any;

    const req = new Request("https://links.sunshade.icu/test-slug", {
      headers: { "cf-connecting-ip": "1.2.3.4" },
    });
    const res = await worker.fetch(req, mockEnv, mockCtx);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("10");
  });

  it("resolves short link from KV cache and redirects 302", async () => {
    const cachedRecord: CachedLinkRecord = {
      id: "lnk_123",
      tenant_id: "ten_456",
      slug: "promo",
      destination_url: "https://example.com/target?fbclid=surveillance123&keep=1",
      is_active: true,
      trust_score: 95,
    };

    (mockEnv.LINKS_KV.get as any).mockResolvedValue(cachedRecord);

    const req = new Request("https://links.sunshade.icu/promo?user=abc", {
      headers: {
        "cf-connecting-ip": "203.0.113.1",
        "cf-ipcountry": "US",
        "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      },
    });

    const res = await worker.fetch(req, mockEnv, mockCtx);
    expect(res.status).toBe(302);
    const location = res.headers.get("location");
    // Should strip fbclid surveillance param and preserve incoming user param and keep param
    expect(location).toContain("keep=1");
    expect(location).toContain("user=abc");
    expect(location).not.toContain("fbclid");
    expect(mockCtx.waitUntil).toHaveBeenCalled();
  });

  it("returns 410 Gone for expired links", async () => {
    const expiredRecord: CachedLinkRecord = {
      id: "lnk_expired",
      tenant_id: "ten_1",
      slug: "old",
      destination_url: "https://example.com",
      is_active: true,
      expires_at: new Date(Date.now() - 3600000).toISOString(),
    };

    (mockEnv.LINKS_KV.get as any).mockResolvedValue(expiredRecord);

    const req = new Request("https://links.sunshade.icu/old");
    const res = await worker.fetch(req, mockEnv, mockCtx);
    expect(res.status).toBe(410);
  });

  it("serves interstitial HTML warning when trust score < 60 without bypass parameter", async () => {
    const riskyRecord: CachedLinkRecord = {
      id: "lnk_risky",
      tenant_id: "ten_1",
      slug: "danger",
      destination_url: "http://untrusted-site.com",
      is_active: true,
      trust_score: 42,
    };

    (mockEnv.LINKS_KV.get as any).mockResolvedValue(riskyRecord);

    const req = new Request("https://links.sunshade.icu/danger");
    const res = await worker.fetch(req, mockEnv, mockCtx);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("Caution: Destination Degraded");
    expect(html).toContain("42/100");
  });

  it("bypasses interstitial warning when bypass_warning=1 is supplied", async () => {
    const riskyRecord: CachedLinkRecord = {
      id: "lnk_risky",
      tenant_id: "ten_1",
      slug: "danger",
      destination_url: "https://untrusted-site.com",
      is_active: true,
      trust_score: 42,
    };

    (mockEnv.LINKS_KV.get as any).mockResolvedValue(riskyRecord);

    const req = new Request("https://links.sunshade.icu/danger?bypass_warning=1");
    const res = await worker.fetch(req, mockEnv, mockCtx);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://untrusted-site.com/");
  });

  it("escapes malicious destination URLs in interstitial warning (SEC_0005)", async () => {
    const maliciousRecord: CachedLinkRecord = {
      id: "lnk_malicious",
      tenant_id: "ten_1",
      slug: "xss",
      destination_url: 'https://evil.com/"<script>alert(1)</script>',
      is_active: true,
      trust_score: 25,
    };

    (mockEnv.LINKS_KV.get as any).mockResolvedValue(maliciousRecord);

    const req = new Request("https://links.sunshade.icu/xss");
    const res = await worker.fetch(req, mockEnv, mockCtx);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("strips incoming surveillance tokens like fbclid and gclid (SEC_0006)", async () => {
    const cachedRecord: CachedLinkRecord = {
      id: "lnk_clean",
      tenant_id: "ten_1",
      slug: "clean-test",
      destination_url: "https://target.com/page",
      is_active: true,
      trust_score: 95,
    };

    (mockEnv.LINKS_KV.get as any).mockResolvedValue(cachedRecord);

    const req = new Request("https://links.sunshade.icu/clean-test?fbclid=incoming123&gclid=ads456&user_param=safe");
    const res = await worker.fetch(req, mockEnv, mockCtx);
    expect(res.status).toBe(302);
    const loc = res.headers.get("location");
    expect(loc).toContain("user_param=safe");
    expect(loc).not.toContain("fbclid");
    expect(loc).not.toContain("gclid");
  });

  it("challenges password-protected links with 401 until valid password provided (SEC_0003)", async () => {
    // "secret123" SHA-256
    const passwordHash = "a665a45920422f9d417e4867efdc4fb8a04a1f3fff1fa07e998e86f7f7a27ae3";
    const protectedRecord: CachedLinkRecord = {
      id: "lnk_protected",
      tenant_id: "ten_1",
      slug: "secret",
      destination_url: "https://target.com/vault",
      is_active: true,
      password_hash: passwordHash,
      trust_score: 90,
    };

    (mockEnv.LINKS_KV.get as any).mockResolvedValue(protectedRecord);

    // 1. No password -> 401
    const req1 = new Request("https://links.sunshade.icu/secret");
    const res1 = await worker.fetch(req1, mockEnv, mockCtx);
    expect(res1.status).toBe(401);
    expect(await res1.text()).toContain('<form method="POST">');

    // 2. Wrong password via POST -> 401 with error (SEC_0003)
    const formDataWrong = new FormData();
    formDataWrong.set("pass", "wrong");
    const req2 = new Request("https://links.sunshade.icu/secret", {
      method: "POST",
      body: formDataWrong,
    });
    const res2 = await worker.fetch(req2, mockEnv, mockCtx);
    expect(res2.status).toBe(401);
    const html = await res2.text();
    expect(html).toContain("Incorrect password");

    // 3. Correct password via POST -> 303 redirect with signed cookie (SEC_0003)
    const formDataRight = new FormData();
    formDataRight.set("pass", "123");
    const req3 = new Request("https://links.sunshade.icu/secret", {
      method: "POST",
      body: formDataRight,
    });
    const res3 = await worker.fetch(req3, mockEnv, mockCtx);
    expect(res3.status).toBe(303);
    expect(res3.headers.get("location")).toBe("https://target.com/vault");
    const setCookie = res3.headers.get("set-cookie") || "";
    expect(setCookie).toContain("sunshade_unlocked_secret=");
    const match = setCookie.match(/sunshade_unlocked_secret=([^;]+)/);
    const validCookieToken = match ? match[1] : "";
    expect(validCookieToken).not.toBe("1");

    // 4. Forged cookie with =1 is rejected with 401 (SEC_0001)
    const reqForged = new Request("https://links.sunshade.icu/secret", {
      headers: { cookie: "sunshade_unlocked_secret=1" },
    });
    const resForged = await worker.fetch(reqForged, mockEnv, mockCtx);
    expect(resForged.status).toBe(401);

    // 5. Subsequent GET with valid signed cookie -> 302 without password prompt
    const req4 = new Request("https://links.sunshade.icu/secret", {
      headers: { cookie: `sunshade_unlocked_secret=${validCookieToken}` },
    });
    const res4 = await worker.fetch(req4, mockEnv, mockCtx);
    expect(res4.status).toBe(302);
    expect(res4.headers.get("location")).toBe("https://target.com/vault");
  });

  it("does not consume a click limit until a protected link redirects", async () => {
    const passwordHash = "a665a45920422f9d417e4867efdc4fb8a04a1f3fff1fa07e998e86f7f7a27ae3";
    const protectedRecord: CachedLinkRecord = {
      id: "lnk_protected_once",
      tenant_id: "ten_1",
      slug: "once-secret",
      destination_url: "https://target.com/once",
      is_active: true,
      password_hash: passwordHash,
      click_limit: 1,
      trust_score: 90,
    };

    (mockEnv.LINKS_KV.get as any).mockImplementation((key: string) => {
      if (key.startsWith("slug:")) return Promise.resolve(protectedRecord);
      return Promise.resolve(null);
    });

    const promptRes = await worker.fetch(new Request("https://links.sunshade.icu/once-secret"), mockEnv, mockCtx);
    expect(promptRes.status).toBe(401);
    expect(mockEnv.LINKS_KV.put).not.toHaveBeenCalledWith("clicks:lnk_protected_once", "1");

    const formData = new FormData();
    formData.set("pass", "123");
    const postRes = await worker.fetch(new Request("https://links.sunshade.icu/once-secret", {
      method: "POST",
      body: formData,
    }), mockEnv, mockCtx);
    expect(postRes.status).toBe(303);
    expect(postRes.headers.get("location")).toBe("https://target.com/once");
    expect(mockEnv.LINKS_KV.put).toHaveBeenCalledWith("clicks:lnk_protected_once", "1");
  });

  it("verifies salted PBKDF2 password hashes (SEC_0004)", async () => {
    // Generate salt and PBKDF2 hash for "topsecret"
    const saltHex = "0102030405060708090a0b0c0d0e0f10";
    const enc = new TextEncoder();
    const saltBytes = new Uint8Array(saltHex.match(/.{1,2}/g)!.map((b) => parseInt(b, 16)));
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      enc.encode("topsecret"),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const derived = await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: saltBytes, iterations: 100000, hash: "SHA-256" },
      keyMaterial,
      256
    );
    const derivedHex = Array.from(new Uint8Array(derived)).map((b) => b.toString(16).padStart(2, "0")).join("");
    const storedHash = `${saltHex}:${derivedHex}`;

    const pbkdf2Record: CachedLinkRecord = {
      id: "lnk_pbkdf2",
      tenant_id: "ten_1",
      slug: "vault",
      destination_url: "https://target.com/classified",
      is_active: true,
      password_hash: storedHash,
      trust_score: 99,
    };
    (mockEnv.LINKS_KV.get as any).mockResolvedValue(pbkdf2Record);

    const formData = new FormData();
    formData.set("pass", "topsecret");
    const req = new Request("https://links.sunshade.icu/vault", { method: "POST", body: formData });
    const res = await worker.fetch(req, mockEnv, mockCtx);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://target.com/classified");
  });

  it("rejects inactive or unverified custom domains with 403 / 404 (SEC_0002)", async () => {
    // 1. Unknown custom domain -> 404
    (mockEnv.LINKS_KV.get as any).mockResolvedValueOnce(null);
    const req1 = new Request("https://unconfigured.example.com/slug");
    const res1 = await worker.fetch(req1, mockEnv, mockCtx);
    expect(res1.status).toBe(404);
    expect(await res1.text()).toContain("Domain not configured");

    // 2. Inactive custom domain -> 403
    (mockEnv.LINKS_KV.get as any).mockResolvedValueOnce({
      hostname: "disabled.example.com",
      tenant_id: "ten_other",
      is_active: false,
      ssl_status: "active",
    });
    const req2 = new Request("https://disabled.example.com/slug");
    const res2 = await worker.fetch(req2, mockEnv, mockCtx);
    expect(res2.status).toBe(403);
    expect(await res2.text()).toContain("Custom domain is inactive or SSL is pending");

    // 3. SSL pending domain -> 403
    (mockEnv.LINKS_KV.get as any).mockResolvedValueOnce({
      hostname: "pending.example.com",
      tenant_id: "ten_other",
      is_active: true,
      ssl_status: "pending",
    });
    const req3 = new Request("https://pending.example.com/slug");
    const res3 = await worker.fetch(req3, mockEnv, mockCtx);
    expect(res3.status).toBe(403);
  });

  it("redirects a custom-domain root to the tenant's current published bio handle", async () => {
    (mockEnv.LINKS_KV.get as any).mockResolvedValueOnce({
      hostname: "go.example.com",
      tenant_id: "49316320-0000-4000-8000-000000000002",
      is_active: true,
      ssl_status: "active",
    });
    const originalFetch = global.fetch;
    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify([{ username: "creator" }]), { status: 200 }));
    global.fetch = fetchSpy;

    try {
      const res = await worker.fetch(new Request("https://go.example.com/"), mockEnv, mockCtx);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("https://links.sunshade.icu/@creator");
      expect(String(fetchSpy.mock.calls[0][0])).toContain("/rest/v1/bio_profiles?");
      expect(String(fetchSpy.mock.calls[0][0])).toContain("tenant_id=eq.49316320-0000-4000-8000-000000000002");
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("chooses custom-domain bio origins from worker environment rather than customer hostname", async () => {
    const originalFetch = global.fetch;

    try {
      (mockEnv.LINKS_KV.get as any).mockResolvedValueOnce({
        hostname: "links-stagecraft.com",
        tenant_id: "tenant_prod",
        is_active: true,
        ssl_status: "active",
      });
      mockEnv.DASHBOARD_ORIGIN = "https://sunshade-links.pages.dev";
      global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify([{ username: "stagecraft" }]), { status: 200 }));
      const productionRes = await worker.fetch(new Request("https://links-stagecraft.com/"), mockEnv, mockCtx);
      expect(productionRes.headers.get("location")).toBe("https://links.sunshade.icu/@stagecraft");

      (mockEnv.LINKS_KV.get as any).mockResolvedValueOnce({
        hostname: "go.example.com",
        tenant_id: "tenant_staging",
        is_active: true,
        ssl_status: "active",
      });
      mockEnv.DASHBOARD_ORIGIN = "https://staging.sunshade-links.pages.dev";
      global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify([{ username: "creator" }]), { status: 200 }));
      const stagingRes = await worker.fetch(new Request("https://go.example.com/"), mockEnv, mockCtx);
      expect(stagingRes.headers.get("location")).toBe("https://links-stag.sunshade.icu/@creator");
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("uses the renamed published bio handle for custom-domain root redirects", async () => {
    (mockEnv.LINKS_KV.get as any).mockResolvedValueOnce({
      hostname: "go.example.com",
      tenant_id: "49316320-0000-4000-8000-000000000002",
      is_active: true,
      ssl_status: "active",
    });
    const originalFetch = global.fetch;
    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify([{ username: "renamed-creator" }]), { status: 200 }));
    global.fetch = fetchSpy;

    try {
      const res = await worker.fetch(new Request("https://go.example.com/"), mockEnv, mockCtx);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("https://links.sunshade.icu/@renamed-creator");
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("returns 404 at a custom-domain root when no published bio exists", async () => {
    (mockEnv.LINKS_KV.get as any).mockResolvedValueOnce({
      hostname: "go.example.com",
      tenant_id: "49316320-0000-4000-8000-000000000002",
      is_active: true,
      ssl_status: "active",
    });
    const originalFetch = global.fetch;
    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }));
    global.fetch = fetchSpy;

    try {
      const res = await worker.fetch(new Request("https://go.example.com/"), mockEnv, mockCtx);
      expect(res.status).toBe(404);
      expect(await res.text()).toContain("Bio profile not found");
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("proxies the platform root to the public product home", async () => {
    mockEnv.DASHBOARD_ORIGIN = "https://sunshade-links-dashboard.pages.dev";
    const originalFetch = global.fetch;
    const fetchSpy = vi.fn().mockResolvedValue(new Response("Public home HTML", { status: 200 }));
    global.fetch = fetchSpy;

    try {
      const res = await worker.fetch(new Request("https://links.sunshade.icu/"), mockEnv, mockCtx);
      expect(res.status).toBe(200);
      expect(await res.text()).toBe("Public home HTML");
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ url: "https://sunshade-links-dashboard.pages.dev/" })
      );
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("reserves dashboard routes and forwards to DASHBOARD_ORIGIN (BUG_0002)", async () => {
    mockEnv.DASHBOARD_ORIGIN = "https://sunshade-links-dashboard.pages.dev";
    const originalFetch = global.fetch;
    const fetchSpy = vi.fn().mockResolvedValue(new Response("Dashboard HTML", { status: 200 }));
    global.fetch = fetchSpy;

    try {
      const req1 = new Request("https://links.sunshade.icu/links");
      const res1 = await worker.fetch(req1, mockEnv, mockCtx);
      expect(res1.status).toBe(200);
      expect(await res1.text()).toBe("Dashboard HTML");
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ url: "https://sunshade-links-dashboard.pages.dev/links" })
      );
      const proxiedRequest = fetchSpy.mock.calls[0][0] as Request;
      expect(proxiedRequest.headers.get("x-forwarded-host")).toBe("links.sunshade.icu");
      expect(proxiedRequest.headers.get("x-forwarded-proto")).toBe("https");
      expect(proxiedRequest.headers.get("x-links-original-host")).toBe("links.sunshade.icu");
      expect(proxiedRequest.headers.get("x-links-original-proto")).toBe("https");
      expect(mockEnv.LINKS_KV.get).not.toHaveBeenCalled();

      const req2 = new Request("https://links.sunshade.icu/api/v1/links", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug: "proxy-body-check" }),
      });
      await worker.fetch(req2, mockEnv, mockCtx);
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ url: "https://sunshade-links-dashboard.pages.dev/api/v1/links" })
      );
      const proxiedPost = fetchSpy.mock.calls[1][0] as Request;
      expect(proxiedPost.method).toBe("POST");
      expect(await proxiedPost.text()).toBe(JSON.stringify({ slug: "proxy-body-check" }));
    } finally {
      global.fetch = originalFetch;
    }
  });



  it("proxies /api/health to the standardized dashboard health endpoint", async () => {
    mockEnv.DASHBOARD_ORIGIN = "https://sunshade-links-dashboard.pages.dev";
    const originalFetch = global.fetch;
    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "healthy" }), { status: 200 }));
    global.fetch = fetchSpy;

    try {
      const res = await worker.fetch(new Request("https://links.sunshade.icu/api/health"), mockEnv, mockCtx);
      expect(res.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ url: "https://sunshade-links-dashboard.pages.dev/api/health" })
      );
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("does not forward custom-domain hosts as trusted SSO origins", async () => {
    mockEnv.DASHBOARD_ORIGIN = "https://sunshade-links-dashboard.pages.dev";
    const originalFetch = global.fetch;
    const fetchSpy = vi.fn().mockResolvedValue(new Response("Dashboard HTML", { status: 200 }));
    global.fetch = fetchSpy;

    try {
      (mockEnv.LINKS_KV.get as any).mockResolvedValueOnce({
        hostname: "go.example.com",
        tenant_id: "ten_custom",
        is_active: true,
        ssl_status: "active",
      });
      const req = new Request("https://go.example.com/login", {
        headers: { "x-links-original-host": "attacker.example" },
      });
      await worker.fetch(req, mockEnv, mockCtx);
      const proxiedRequest = fetchSpy.mock.calls[0][0] as Request;
      expect(proxiedRequest.headers.get("x-links-original-host")).toBeNull();
      expect(proxiedRequest.headers.get("x-forwarded-host")).toBeNull();
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("enforces click_limit and returns 410 Gone when cap reached (BUG_0007)", async () => {
    const limitedRecord: CachedLinkRecord = {
      id: "lnk_click_limited",
      tenant_id: "ten_1",
      slug: "capped",
      destination_url: "https://example.com/one-time",
      is_active: true,
      click_limit: 2,
    };
    (mockEnv.LINKS_KV.get as any).mockImplementation((key: string) => {
      if (key.startsWith("slug:")) return Promise.resolve(limitedRecord);
      if (key === "clicks:lnk_click_limited") return Promise.resolve("2");
      return Promise.resolve(null);
    });

    const req = new Request("https://links.sunshade.icu/capped");
    const res = await worker.fetch(req, mockEnv, mockCtx);
    expect(res.status).toBe(410);
    expect(await res.text()).toContain("Link Click Limit Exceeded");
  });


  it("uses the Durable Object counter for click-limit reservations when bound", async () => {
    const limitedRecord: CachedLinkRecord = {
      id: "lnk_durable_limited",
      tenant_id: "ten_1",
      slug: "durable-capped",
      destination_url: "https://example.com/limited",
      is_active: true,
      click_limit: 10,
    };
    (mockEnv.LINKS_KV.get as any).mockImplementation((key: string) => {
      if (key.startsWith("slug:")) return Promise.resolve(limitedRecord);
      return Promise.resolve(null);
    });
    const counterFetch = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ allowed: true, count: 5 })));
    const objectId = {} as DurableObjectId;
    const getStub = vi.fn().mockReturnValue({ fetch: counterFetch });
    mockEnv.CLICK_COUNTER = {
      idFromName: vi.fn().mockReturnValue(objectId),
      get: getStub,
    } as any;

    const res = await worker.fetch(new Request("https://links.sunshade.icu/durable-capped"), mockEnv, mockCtx);

    expect(res.status).toBe(302);
    expect(getStub).toHaveBeenCalledWith(objectId);
    expect(counterFetch).toHaveBeenCalledTimes(2);
    const actions = counterFetch.mock.calls.map((call) => JSON.parse((call[1] as RequestInit).body as string).action);
    expect(actions).toEqual(["peek", "reserve"]);
    expect(mockEnv.LINKS_KV.put).not.toHaveBeenCalledWith("clicks:lnk_durable_limited", expect.anything());
  });

  it("fails closed when the Durable Object click counter is unavailable", async () => {
    const limitedRecord: CachedLinkRecord = {
      id: "lnk_counter_unavailable",
      tenant_id: "ten_1",
      slug: "counter-unavailable",
      destination_url: "https://example.com/limited",
      is_active: true,
      click_limit: 1,
    };
    (mockEnv.LINKS_KV.get as any).mockImplementation((key: string) => {
      if (key.startsWith("slug:")) return Promise.resolve(limitedRecord);
      if (key === "clicks:lnk_counter_unavailable") return Promise.resolve("0");
      return Promise.resolve(null);
    });
    const counterFetch = vi.fn().mockResolvedValue(new Response("error", { status: 503 }));
    mockEnv.CLICK_COUNTER = {
      idFromName: vi.fn().mockReturnValue({} as DurableObjectId),
      get: vi.fn().mockReturnValue({ fetch: counterFetch }),
    } as any;

    const res = await worker.fetch(new Request("https://links.sunshade.icu/counter-unavailable"), mockEnv, mockCtx);

    expect(res.status).toBe(503);
    expect(await res.text()).toContain("Click limit enforcement unavailable");
  });

  it("seeds ClickCounter once from legacy KV counts on rollout so exhausted links stay blocked", async () => {
    const stored = new Map<string, number>();
    const state = {
      storage: {
        get: vi.fn().mockImplementation((key: string) => Promise.resolve(stored.get(key))),
        put: vi.fn().mockImplementation((key: string, value: number) => {
          stored.set(key, value);
          return Promise.resolve();
        }),
      },
    };
    (mockEnv.LINKS_KV.get as any).mockImplementation((key: string) => {
      if (key === "clicks:lnk_seed") return Promise.resolve("3");
      return Promise.resolve(null);
    });
    const counter = new ClickCounter(state as any, mockEnv);
    const originalFetch = global.fetch;
    global.fetch = vi.fn().mockResolvedValue(new Response(null, {
      status: 200,
      headers: { "content-range": "0-0/0" },
    }));

    try {
      const res1 = await counter.fetch(new Request("https://click-counter.internal/", {
        method: "POST",
        body: JSON.stringify({ action: "reserve", limit: 4, linkId: "lnk_seed" }),
      }));
      expect(res1.status).toBe(200);
      expect(await res1.json()).toEqual({ allowed: true, count: 4 });
      expect(stored.get("count")).toBe(4);

      // Subsequent request is rejected using persisted DO storage without re-reading KV
      const res2 = await counter.fetch(new Request("https://click-counter.internal/", {
        method: "POST",
        body: JSON.stringify({ action: "peek", limit: 4, linkId: "lnk_seed" }),
      }));
      expect(res2.status).toBe(200);
      expect(await res2.json()).toEqual({ allowed: false, count: 4 });
      expect(mockEnv.LINKS_KV.get).toHaveBeenCalledTimes(1);
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("redirects auth-prefixed shortlinks like /author-guide instead of proxying to the dashboard", async () => {
    const cachedRecord: CachedLinkRecord = {
      id: "lnk_author_guide",
      tenant_id: "ten_1",
      slug: "author-guide",
      destination_url: "https://example.com/guides/author",
      is_active: true,
      trust_score: 95,
    };
    (mockEnv.LINKS_KV.get as any).mockResolvedValue(cachedRecord);

    const res = await worker.fetch(new Request("https://links.sunshade.icu/author-guide"), mockEnv, mockCtx);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://example.com/guides/author");
  });

  it("enforces rate limits on repeated failed password attempts (SEC_0003)", async () => {
    const protectedRecord: CachedLinkRecord = {
      id: "lnk_protected_limit",
      tenant_id: "ten_1",
      slug: "bruteforce",
      destination_url: "https://example.com/vault",
      is_active: true,
      password_hash: "wronghash",
    };
    (mockEnv.LINKS_KV.get as any).mockResolvedValue(protectedRecord);

    // Make 5 failed attempts
    for (let i = 0; i < 5; i++) {
      const formData = new FormData();
      formData.set("pass", `bad_${i}`);
      const req = new Request("https://links.sunshade.icu/bruteforce", {
        method: "POST",
        body: formData,
        headers: { "cf-connecting-ip": "198.51.100.99" },
      });
      await worker.fetch(req, mockEnv, mockCtx);
    }

    // 6th attempt should be rate limited with 429
    const formData = new FormData();
    formData.set("pass", "bad_6");
    const req6 = new Request("https://links.sunshade.icu/bruteforce", {
      method: "POST",
      body: formData,
      headers: { "cf-connecting-ip": "198.51.100.99" },
    });
    const res6 = await worker.fetch(req6, mockEnv, mockCtx);
    expect(res6.status).toBe(429);
    expect(await res6.text()).toContain("Too Many Password Attempts");
  });

  it("purges KV cache via authenticated /api/cache/purge endpoint (BUG_0006)", async () => {
    const purgeReq = new Request("https://links.sunshade.icu/api/cache/purge", {
      method: "POST",
      headers: {
        Authorization: "Bearer mock-key",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        slug: "purged-slug",
        channelTag: "new-tag",
        oldChannelTag: "old-tag",
        hostnames: ["links.sunshade.icu", "custom.domain.com"],
      }),
    });

    const res = await worker.fetch(purgeReq, mockEnv, mockCtx);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { success: boolean; purged: boolean };
    expect(json.success).toBe(true);
    expect(mockEnv.LINKS_KV.delete).toHaveBeenCalledWith("slug:links.sunshade.icu:purged-slug");
    expect(mockEnv.LINKS_KV.delete).toHaveBeenCalledWith("slug:links.sunshade.icu:purged-slug:direct");
    expect(mockEnv.LINKS_KV.delete).toHaveBeenCalledWith("slug:links.sunshade.icu:purged-slug:new-tag");
    expect(mockEnv.LINKS_KV.delete).toHaveBeenCalledWith("slug:links.sunshade.icu:purged-slug:old-tag");
    expect(mockEnv.LINKS_KV.delete).toHaveBeenCalledWith("slug:custom.domain.com:purged-slug");
    expect(mockEnv.LINKS_KV.delete).toHaveBeenCalledWith("slug:custom.domain.com:purged-slug:old-tag");
  });

  it("rejects unauthorized or substring token on /api/cache/purge (SEC_0003)", async () => {
    const unauthorizedReq = new Request("https://links.sunshade.icu/api/cache/purge", {
      method: "POST",
      headers: {
        Authorization: "Bearer mock",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ slug: "purged-slug" }),
    });

    const res = await worker.fetch(unauthorizedReq, mockEnv, mockCtx);
    expect(res.status).toBe(401);
  });

  it("synchronously reserves click count before redirecting (BUG_0001)", async () => {
    const clickLimitRecord: CachedLinkRecord = {
      id: "lnk_click_atomic",
      tenant_id: "ten_1",
      slug: "atomic-click",
      destination_url: "https://example.com/target",
      is_active: true,
      click_limit: 10,
    };
    (mockEnv.LINKS_KV.get as any).mockImplementation((key: string) => {
      if (key.startsWith("slug:")) return Promise.resolve(clickLimitRecord);
      if (key === "clicks:lnk_click_atomic") return Promise.resolve("4");
      return Promise.resolve(null);
    });

    const req = new Request("https://links.sunshade.icu/atomic-click");
    const res = await worker.fetch(req, mockEnv, mockCtx);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://example.com/target");
    // Verify synchronous KV put for reserved click
    expect(mockEnv.LINKS_KV.put).toHaveBeenCalledWith("clicks:lnk_click_atomic", "5");
  });

  it("falls back to public bio route /@slug when shortlink is not found (BUG_0002)", async () => {
    (mockEnv.LINKS_KV.get as any).mockResolvedValue(null);

    // Mock fetch for Supabase DB miss
    const originalFetch = global.fetch;
    global.fetch = vi.fn().mockResolvedValue(new Response("[]", { status: 200 }));

    try {
      const req = new Request("https://links.sunshade.icu/tymz");
      const res = await worker.fetch(req, mockEnv, mockCtx);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("https://links.sunshade.icu/@tymz");
    } finally {
      global.fetch = originalFetch;
    }
  });
});

describe("Worker Queue Handler", () => {
  it("retries batch when Supabase credentials are missing (BUG_0008)", async () => {
    const mockBatch = {
      messages: [{ id: "m-1", body: {} }],
      ackAll: vi.fn(),
      retryAll: vi.fn(),
    };
    const incompleteEnv: Env = {
      LINKS_KV: {} as any,
      TELEMETRY_QUEUE: {} as any,
      RATE_LIMITER: {} as any,
    };

    await worker.queue(mockBatch as any, incompleteEnv);
    expect(mockBatch.retryAll).toHaveBeenCalled();
    expect(mockBatch.ackAll).not.toHaveBeenCalled();
  });

  it("retries batch on Supabase RPC failure (BUG_0008)", async () => {
    const mockBatch = {
      messages: [{ id: "m-1", body: {} }],
      ackAll: vi.fn(),
      retryAll: vi.fn(),
    };
    global.fetch = vi.fn().mockResolvedValue(new Response("Internal Server Error", { status: 500 }));
    const mockEnv: Env = {
      LINKS_KV: {} as any,
      TELEMETRY_QUEUE: {} as any,
      RATE_LIMITER: {} as any,
      SUPABASE_URL: "https://mock.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "mock-key",
    };

    await worker.queue(mockBatch as any, mockEnv);
    expect(mockBatch.retryAll).toHaveBeenCalled();
    expect(mockBatch.ackAll).not.toHaveBeenCalled();
  });
  it("ingests click telemetry batch into Supabase RPC", async () => {
    const mockBatch = {
      messages: [
        {
          id: "msg-1",
          body: {
            link_id: "lnk-1",
            tenant_id: "ten-1",
            device_type: "mobile",
            browser: "safari",
            os: "ios",
            country_code: "US",
            is_bot: false,
            click_timestamp: new Date().toISOString(),
          },
        },
      ],
      ackAll: vi.fn(),
      retryAll: vi.fn(),
    };

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, inserted: 1 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    global.fetch = mockFetch;

    const mockEnv: Env = {
      LINKS_KV: {} as any,
      TELEMETRY_QUEUE: {} as any,
      RATE_LIMITER: {} as any,
      SUPABASE_URL: "https://mock.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "mock-key",
    };

    await worker.queue(mockBatch as any, mockEnv);

    expect(mockFetch).toHaveBeenCalledWith(
      "https://mock.supabase.co/rest/v1/rpc/ingest_click_batch",
      expect.objectContaining({
        method: "POST",
      })
    );
    expect(mockBatch.ackAll).toHaveBeenCalled();
  });
});

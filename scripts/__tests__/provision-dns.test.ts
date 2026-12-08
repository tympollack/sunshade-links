import { describe, it, expect, vi } from "vitest";
import { buildDnsProvisionPlan, executeDnsProvisioning } from "../provision-links-dns";

describe("provision-links-dns", () => {
  it("generates correct DNS records, page rules, and strict SSL settings", () => {
    const plan = buildDnsProvisionPlan("sunshade-links-edge.workers.dev");

    expect(plan.dnsRecords).toHaveLength(1);
    expect(plan.dnsRecords.some((r) => r.name === "links.sunshade.icu")).toBe(false);
    expect(plan.dnsRecords.some((r) => r.name === "staging-links.sunshade.icu")).toBe(false);

    const fallbackCname = plan.dnsRecords.find((r) => r.name === "cname.links.sunshade.icu");
    expect(fallbackCname?.type).toBe("CNAME");
    expect(fallbackCname?.content).toBe("sunshade-links-edge.workers.dev");
    expect(fallbackCname?.proxied).toBe(true);

    // Page rule proxying pymenergy.com/links* -> links.sunshade.icu/*
    const proxyRule = plan.pageRules.find((pr) =>
      pr.targets.some((t) => t.constraint.value === "pymenergy.com/links*")
    );
    expect(proxyRule).toBeDefined();
    expect(proxyRule?.actions[0].id).toBe("forwarding_url");
    expect(proxyRule?.actions[0].value).toEqual({
      url: "https://links.sunshade.icu/$1",
      status_code: 301,
    });

    // SSL / TLS 1.3 / HSTS settings
    expect(plan.sslSettings.min_tls_version).toBe("1.3");
    expect(plan.sslSettings.always_use_https).toBe("on");
    expect(plan.sslSettings.security_header?.strict_transport_security?.max_age).toBe(31536000);
  });

  it("handles missing token cleanly", async () => {
    const res = await executeDnsProvisioning("", "zone-123");
    expect(res.success).toBe(false);
    expect(res.errors[0]).toContain("Missing Cloudflare API Token");
  });

  it("provisions records through mocked Cloudflare API", async () => {
    const mockFetch = vi.fn().mockImplementation(async () => {
      return {
        ok: true,
        json: async () => ({ success: true, result: {} }),
      } as unknown as Response;
    });

    const res = await executeDnsProvisioning("cf_valid_token", "zone_test_456", mockFetch);
    expect(res.success).toBe(true);
    expect(res.applied).toBeGreaterThanOrEqual(4);
    expect(mockFetch).toHaveBeenCalled();
  });

  it("fails provisioning when SSL / TLS settings return non-2xx (ANALYSIS_0006)", async () => {
    const mockFetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/settings/ssl")) {
        return {
          ok: false,
          statusText: "Bad Request",
          json: async () => ({ errors: [{ message: "Invalid SSL mode" }] }),
        } as unknown as Response;
      }
      return {
        ok: true,
        json: async () => ({ success: true, result: {} }),
      } as unknown as Response;
    });

    const res = await executeDnsProvisioning("cf_valid_token", "zone_test_456", mockFetch);
    expect(res.success).toBe(false);
    expect(res.errors.some((e) => e.includes("SSL mode setting failed"))).toBe(true);
  });

  it("does not post foreign domain page rules to primary zone (ANALYSIS_0003)", async () => {
    const postedRules: any[] = [];
    const mockFetch = vi.fn().mockImplementation(async (url: string, opts: any) => {
      if (url.includes("/pagerules") && opts?.body) {
        postedRules.push(JSON.parse(opts.body));
      }
      return {
        ok: true,
        json: async () => ({ success: true, result: {} }),
      } as unknown as Response;
    });

    await executeDnsProvisioning("cf_valid_token", "zone_test_456", mockFetch);
    for (const rule of postedRules) {
      const targetVal = rule.targets[0]?.constraint?.value;
      expect(targetVal).not.toContain("pymenergy.com");
    }
  });
});

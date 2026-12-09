import { describe, it, expect, vi } from "vitest";
import { reconcilePagesProjectCompatibility } from "../cloudflare-pages-compat.mjs";

describe("cloudflare-pages-compat reconcilePagesProjectCompatibility", () => {
  const parseErrorMessage = (payload: any, fallback: string) =>
    payload?.errors?.[0]?.message || fallback;

  it("creates new Pages project with compatibility_date and nodejs_compat for preview and production", async () => {
    const cfRequest = vi.fn(async (_path: string, options?: RequestInit) => {
      if (!options?.method || options.method === "GET") {
        return { ok: false, status: 404, payload: { success: false, errors: [{ message: "Not found" }] } };
      }
      return { ok: true, status: 200, payload: { success: true, result: { name: "sunshade-links" } } };
    });

    await reconcilePagesProjectCompatibility({
      projectName: "sunshade-links",
      accountId: "acc",
      cfRequest,
      parseErrorMessage,
    });

    expect(cfRequest).toHaveBeenCalledTimes(2);
    const postInit = cfRequest.mock.calls[1][1] as RequestInit;
    expect(postInit.method).toBe("POST");
    const body = JSON.parse(postInit.body as string);
    expect(body.deployment_configs.preview.compatibility_flags).toContain("nodejs_compat");
    expect(body.deployment_configs.preview.compatibility_date).toBeTruthy();
    expect(body.deployment_configs.production.compatibility_flags).toContain("nodejs_compat");
    expect(body.deployment_configs.production.compatibility_date).toBeTruthy();
  });

  it("patches existing Pages project when preview or production lacks nodejs_compat", async () => {
    const cfRequest = vi.fn(async (_path: string, options?: RequestInit) => {
      if (!options?.method || options.method === "GET") {
        return {
          ok: true,
          status: 200,
          payload: {
            success: true,
            result: {
              name: "sunshade-links",
              deployment_configs: {
                preview: { compatibility_flags: [] },
                production: { compatibility_date: "2025-01-01", compatibility_flags: ["custom_flag"] },
              },
            },
          },
        };
      }
      return { ok: true, status: 200, payload: { success: true, result: { name: "sunshade-links" } } };
    });

    await reconcilePagesProjectCompatibility({
      projectName: "sunshade-links",
      accountId: "acc",
      cfRequest,
      parseErrorMessage,
    });

    expect(cfRequest).toHaveBeenCalledTimes(2);
    const patchInit = cfRequest.mock.calls[1][1] as RequestInit;
    expect(patchInit.method).toBe("PATCH");
    const body = JSON.parse(patchInit.body as string);
    expect(body.deployment_configs.preview.compatibility_flags).toEqual(["nodejs_compat"]);
    expect(body.deployment_configs.preview.compatibility_date).toBeTruthy();
    expect(body.deployment_configs.production.compatibility_flags).toEqual(["custom_flag", "nodejs_compat"]);
    expect(body.deployment_configs.production.compatibility_date).toBe("2025-01-01");
  });
});

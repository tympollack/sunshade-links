import { describe, it, expect, vi } from "vitest";
import { GET as healthCheck } from "../app/api/health/route";

vi.mock("@digitalcanopy/health", () => ({
  createHealthRouteHandler: () => async () =>
    new Response(JSON.stringify({ status: "healthy", checks: { database: { status: "up" } } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  pingSupabase: vi.fn(),
}));

describe("Health Check API Endpoint", () => {
  it("returns healthy status from the shared DigitalCanopy health handler", async () => {
    const res = await healthCheck(new Request("http://localhost/api/health"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("healthy");
    expect(json.checks.database.status).toBe("up");
  });
});

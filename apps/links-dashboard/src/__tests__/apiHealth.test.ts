import { describe, it, expect } from "vitest";
import { GET as healthCheck } from "../app/api/health/route";

describe("Health Check API Endpoint", () => {
  it("returns standardized health, build, and DigitalCanopy dependency telemetry", async () => {
    const res = await healthCheck(new Request("http://localhost/api/health"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("healthy");
    expect(json.appId).toBe("sunshade-links");
    expect(json.version).toBe("0.1.0");
    expect(json.build).toBeDefined();
    expect(json.dependencies.digitalCanopy["@digitalcanopy/health"]).toBeDefined();
    expect(json.dependencies.digitalCanopy["@digitalcanopy/ui"]).toBeDefined();
    expect(json.dependencies.digitalCanopy["@digitalcanopy/supabase"]).toBeDefined();
    expect(json.dependencies.digitalCanopy["@digitalcanopy/analytics"]).toBeDefined();
    expect(json.dependencies.resolvedDigitalCanopy["@digitalcanopy/health"]).toMatch(/^\d+\.\d+\.\d+/);
  });
});

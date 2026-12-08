export const runtime = "edge";

import healthManifest from "@/lib/healthManifest.generated.json";

interface HealthCheck {
  status: "up" | "down";
  latencyMs: number;
  configured: boolean;
  statusCode?: number;
  error?: string;
}

async function pingDatabase(): Promise<HealthCheck> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url) {
    return { status: "up", latencyMs: 0, configured: false };
  }

  const startedAt = Date.now();
  try {
    const response = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/`, {
      method: "HEAD",
      headers: anonKey ? { apikey: anonKey } : {},
      signal: AbortSignal.timeout(1500),
    });
    const latencyMs = Math.max(0, Date.now() - startedAt);
    const up = response.ok || response.status === 401;
    return {
      status: up ? "up" : "down",
      latencyMs,
      configured: true,
      statusCode: response.status,
      ...(up ? {} : { error: `Supabase HTTP ${response.status}` }),
    };
  } catch (error) {
    return {
      status: "down",
      latencyMs: Math.max(0, Date.now() - startedAt),
      configured: true,
      error: error instanceof Error ? error.message : "Supabase ping failed",
    };
  }
}

export async function GET(request: Request): Promise<Response> {
  const database = await pingDatabase();
  const checks: Record<string, unknown> = {};
  if (database.configured) {
    checks.database = {
      status: database.status,
      latencyMs: database.latencyMs,
      ...(database.statusCode ? { statusCode: database.statusCode } : {}),
      ...(database.error ? { error: database.error } : {}),
    };
  }

  const host = request.headers.get("x-links-original-host") || request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  const environment = host.includes("-stag") || host.includes("staging") ? "staging" : healthManifest.build.environment;
  const status = database.status === "down" ? "unhealthy" : "healthy";
  const timestamp = new Date().toISOString();

  return Response.json(
    {
      status,
      appId: healthManifest.appId,
      displayName: healthManifest.displayName,
      version: healthManifest.version,
      uptime: 0,
      deploymentTimestamp: healthManifest.deploymentTimestamp,
      timestamp,
      build: {
        ...healthManifest.build,
        environment,
      },
      dependencies: healthManifest.dependencies,
      ...(Object.keys(checks).length > 0 ? { checks } : {}),
    },
    {
      status: status === "unhealthy" ? 503 : 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Access-Control-Allow-Origin": "*",
      },
    }
  );
}

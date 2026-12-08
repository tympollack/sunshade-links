export const runtime = "edge";

import { createHealthRouteHandler, pingSupabase } from "@digitalcanopy/health";

export const GET = createHealthRouteHandler({
  appId: "sunshade-links",
  displayName: "SunShade Links Dashboard API",
  supabase: false,
  criticalChecks: ["database"],
  getChecks: async () => {
    const database = await pingSupabase({
      url: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
      anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY,
    });
    return {
      database: database as any,
      kv: { status: "up" },
    };
  },
});

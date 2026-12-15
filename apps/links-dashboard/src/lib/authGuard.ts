import { getServiceSupabase } from "./supabase";
import { getSupabaseAuthCookieName } from "./supabaseAuthCookie";

export interface AuthContext {
  tenantId: string;
  userId: string;
  role: "admin" | "member" | "service_role";
  authType: "api_key" | "jwt" | "dev";
  email?: string | null;
  userMetadata?: Record<string, unknown>;
}

export class AuthError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 401, code = "UNAUTHORIZED") {
    super(message);
    this.name = "AuthError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Constant-time string comparison to prevent timing attacks
 */
export function timingSafeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }

  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

async function hashApiKey(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function parseCookieHeader(cookieHeader: string): Array<{ name: string; value: string }> {
  return cookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const eq = part.indexOf("=");
      const name = eq >= 0 ? part.slice(0, eq) : part;
      const rawValue = eq >= 0 ? part.slice(eq + 1) : "";
      try {
        return { name, value: decodeURIComponent(rawValue) };
      } catch {
        return { name, value: rawValue };
      }
    });
}

function decodeBase64Url(value: string): string | null {
  try {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function extractSupabaseAccessToken(cookieHeader: string): string | null {
  const baseName = getSupabaseAuthCookieName();
  if (!baseName) return null;

  let whole: string | undefined;
  const chunksByIndex = new Map<number, string>();

  for (const cookie of parseCookieHeader(cookieHeader)) {
    if (cookie.name === baseName) {
      whole = cookie.value;
      continue;
    }

    if (!cookie.name.startsWith(`${baseName}.`)) continue;
    const suffix = cookie.name.slice(baseName.length + 1);
    if (!/^\d+$/.test(suffix)) continue;
    chunksByIndex.set(Number(suffix), cookie.value);
  }

  const chunks: string[] = [];
  if (whole !== undefined) {
    chunks.push(whole);
  } else {
    for (let index = 0; ; index += 1) {
      const chunk = chunksByIndex.get(index);
      if (chunk === undefined) break;
      chunks.push(chunk);
    }
  }

  let value = chunks.join("");
  if (!value) return null;

  if (value.startsWith("base64-")) {
    const decoded = decodeBase64Url(value.slice("base64-".length));
    if (!decoded) return null;
    value = decoded;
  }

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(value);
  } catch {
    parsed = null;
  }

  if (Array.isArray(parsed) && typeof parsed[0] === "string") {
    return parsed[0];
  }
  if (parsed && typeof parsed === "object") {
    const token = (parsed as { access_token?: unknown }).access_token;
    if (typeof token === "string") return token;
  }

  if (value.split(".").length === 3) {
    return value;
  }

  return null;
}

/**
 * Verifies Bearer token or cookie from request headers
 */
export async function authenticateRequest(request: Request): Promise<AuthContext> {
  // Allow test / dev environment bypass if explicitly configured
  const devBypassKey = process.env.DEV_AUTH_BYPASS_KEY;
  const authHeader = request.headers.get("authorization") || request.headers.get("Authorization");

  if (!authHeader) {
    // Check for cookie token in browser context
    const cookieHeader = request.headers.get("cookie") || "";
    const accessToken = extractSupabaseAccessToken(cookieHeader);
    if (accessToken) {
      return verifyJwtToken(accessToken);
    }

    throw new AuthError("Missing Authorization header or session cookie", 401, "MISSING_CREDENTIALS");
  }

  const parts = authHeader.trim().split(" ");
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") {
    throw new AuthError("Malformed Authorization header. Format: Bearer <token>", 401, "MALFORMED_HEADER");
  }

  const token = parts[1].trim();
  const masterKey = process.env.MASTER_API_KEY || process.env.SUNSHADE_API_KEY || process.env.LINKS_API_KEY;
  if (masterKey && timingSafeCompare(token, masterKey)) {
    return {
      tenantId: "00000000-0000-0000-0000-000000000000",
      userId: "usr_system",
      role: "service_role",
      authType: "api_key",
    };
  }

  // 1. Check for API Key (prefix tk_live_ or tk_test_)
  if (token.startsWith("tk_live_") || token.startsWith("tk_test_")) {
    return verifyApiKey(token);
  }

  // 2. Dev Bypass Key match
  if (devBypassKey && timingSafeCompare(token, devBypassKey)) {
    return {
      tenantId: "ten_dev",
      userId: "usr_dev_admin",
      role: "admin",
      authType: "dev",
    };
  }

  // 3. Fallback to Supabase JWT verification
  return verifyJwtToken(token);
}

/**
 * Verifies live/test tenant API keys timing-safely
 */
async function verifyApiKey(apiKey: string): Promise<AuthContext> {
  const masterKey = process.env.MASTER_API_KEY || process.env.SUNSHADE_API_KEY || process.env.LINKS_API_KEY;
  if (masterKey && timingSafeCompare(apiKey, masterKey)) {
    return {
      tenantId: "00000000-0000-0000-0000-000000000000",
      userId: "usr_system",
      role: "service_role",
      authType: "api_key",
    };
  }

  // Query Supabase for matching tenant API key
  try {
    const supabase = getServiceSupabase();
    const apiKeyHash = await hashApiKey(apiKey);
    const { data: tenant, error } = await supabase
      .schema("tracker" as any)
      .from("tenants")
      .select("id, slug, metadata, deleted_at")
      .eq("api_key_hash", apiKeyHash)
      .single();

    if (!error && tenant && !tenant.deleted_at) {
      // tracker.tenants has no `role` column; workspace API keys are admin-scoped
      // unless explicitly restricted via tenant metadata.
      const metadata = (tenant.metadata && typeof tenant.metadata === "object"
        ? tenant.metadata
        : {}) as Record<string, unknown>;
      const configuredRole = metadata.api_key_role ?? metadata.role;
      const role: "admin" | "member" = configuredRole === "member" ? "member" : "admin";

      return {
        tenantId: tenant.id,
        userId: `usr_${tenant.slug || tenant.id}`,
        role,
        authType: "api_key",
      };
    }
  } catch {
    // Database check fallback
  }

  throw new AuthError("Invalid or revoked API key", 401, "INVALID_API_KEY");
}

/**
 * Verifies Supabase JWT token
 */
async function verifyJwtToken(token: string): Promise<AuthContext> {
  try {
    const supabase = getServiceSupabase();
    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data.user) {
      throw new AuthError("Your session is invalid or expired. Please sign in again.", 401, "INVALID_TOKEN");
    }

    let tenantId = data.user.app_metadata?.tenant_id as string | undefined;
    let workspaceRole = data.user.app_metadata?.role as string | undefined;

    if (!tenantId) {
      try {
        const memberships = await supabase
          .schema("tracker" as any)
          .from("tenant_members")
          .select("tenant_id, role")
          .eq("user_id", data.user.id);
        const rows = Array.isArray(memberships.data) ? memberships.data : [];
        const preferred = rows.find((row: any) => row.role === "owner") || rows.find((row: any) => row.role === "admin") || rows[0];
        tenantId = preferred?.tenant_id;
        workspaceRole = preferred?.role || workspaceRole;
      } catch {
        // Fall through to the legacy subject-derived tenant below.
      }
    }

    return {
      tenantId: tenantId || data.user.id,
      userId: data.user.id,
      role: workspaceRole === "owner" || workspaceRole === "admin" ? "admin" : "member",
      authType: "jwt",
      email: data.user.email ?? null,
      userMetadata: (data.user.user_metadata && typeof data.user.user_metadata === "object"
        ? data.user.user_metadata
        : {}) as Record<string, unknown>,
    };
  } catch (err: unknown) {
    if (err instanceof AuthError) throw err;
    throw new AuthError("Failed to authenticate JWT token", 401, "AUTH_FAILURE");
  }
}

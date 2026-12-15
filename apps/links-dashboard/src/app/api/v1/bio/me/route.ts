export const runtime = "edge";

import { NextRequest, NextResponse } from "next/server";
import * as authGuard from "@/lib/authGuard";
import { getServiceSupabase } from "@/lib/supabase";
import {
  deriveIdentityDefaults,
  fetchAccountIdentity,
  fetchBioProfileByTenant,
  hydrateBioProfileAvatar,
  mapBioProfileRow,
} from "@/lib/bioService";

export async function GET(request: NextRequest) {
  let auth;
  try {
    auth = await authGuard.authenticateRequest(request);
  } catch (err) {
    if (err instanceof authGuard.AuthError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.status || 401 });
    }
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getServiceSupabase();
  const [{ row, error }, accountIdentity] = await Promise.all([
    fetchBioProfileByTenant(supabase, auth.tenantId),
    fetchAccountIdentity(supabase, auth.userId),
  ]);

  if (error) {
    return NextResponse.json({ success: false, error: "Failed to load bio profile" }, { status: 500 });
  }

  let profile = null;
  if (row) {
    const mapped = mapBioProfileRow(row);
    if (!mapped.avatarUserId) mapped.avatarUserId = auth.userId;
    profile = await hydrateBioProfileAvatar(supabase, mapped);
  }

  return NextResponse.json({
    success: true,
    data: {
      profile,
      isPublished: row?.is_published === true,
      identity: deriveIdentityDefaults(auth, accountIdentity),
    },
  });
}

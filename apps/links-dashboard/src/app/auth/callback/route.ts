export const runtime = 'edge';

import { NextResponse } from 'next/server';
import { createAuthServerClient, sanitizeNextPath } from '../../../lib/serverAuth';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = sanitizeNextPath(url.searchParams.get('next'));
  const supabase = await createAuthServerClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }

  return NextResponse.redirect(new URL('/login?error=auth-callback-failed', url.origin));
}

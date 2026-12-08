export const runtime = 'edge';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createAuthServerClient, getHubLoginUrl, sanitizeNextPath } from '../../lib/serverAuth';

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<{ next?: string; error?: string; direct?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const next = sanitizeNextPath(typeof params.next === 'string' ? params.next : null);
  const supabase = await createAuthServerClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) redirect(next);

  const headerList = await headers();
  const host = headerList.get('x-forwarded-host') || headerList.get('host') || '';
  const proto = headerList.get('x-forwarded-proto') || 'https';
  // SunShade subdomains share the Hub auth cookie, so Hub can return directly
  // to the product destination without a token-bearing callback hop.
  const returnUrl = `${proto}://${host}${next}`;
  redirect(getHubLoginUrl(returnUrl, host));
}

export const runtime = 'edge';

import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { LocalSignInCard } from '../../components/auth/LocalSignInCard';
import { createAuthServerClient, getHubLoginUrl, sanitizeNextPath } from '../../lib/serverAuth';

function getErrorDescription(errorCode: string): string {
  switch (errorCode) {
    case 'auth-callback-failed':
      return 'We could not verify your sign-in callback on this origin. Please try signing in again.';
    case 'missing-credentials':
      return 'The sign-in callback did not include valid session credentials.';
    default:
      return 'Authentication could not be completed. Please try signing in again.';
  }
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<{ next?: string; error?: string; direct?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const next = sanitizeNextPath(typeof params.next === 'string' ? params.next : null);
  const errorCode = typeof params.error === 'string' ? params.error : null;

  const supabase = await createAuthServerClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) redirect(next);

  const headerList = await headers();
  const requestHost = headerList.get('host') || '';
  const forwardedHost = headerList.get('x-links-original-host') || headerList.get('x-forwarded-host') || '';
  const host = forwardedHost === 'sunshade.icu' || forwardedHost.endsWith('.sunshade.icu') ? forwardedHost : requestHost;
  const proto = host === forwardedHost
    ? headerList.get('x-links-original-proto') || headerList.get('x-forwarded-proto') || 'https'
    : headerList.get('x-forwarded-proto') || 'https';
  const isSunShadeDomain = host === 'sunshade.icu' || host.endsWith('.sunshade.icu');

  if (errorCode) {
    const retryHref = `/login?next=${encodeURIComponent(next)}`;
    return (
      <main className="mx-auto flex min-h-[calc(100dvh-57px)] max-w-md flex-col justify-center px-4 py-12">
        <div role="alert" className="rounded-2xl border border-rose-500/30 bg-slate-900/75 p-6 text-center shadow-xl">
          <p className="text-xs font-mono uppercase tracking-wider text-rose-400">Sign-in error</p>
          <h1 className="mt-2 text-xl font-bold text-white">Unable to complete sign-in</h1>
          <p className="mt-3 text-sm leading-6 text-slate-300">{getErrorDescription(errorCode)}</p>
          <div className="mt-6 flex flex-col gap-2">
            <Link
              href={retryHref}
              className="rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400"
            >
              Try signing in again
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:border-slate-500"
            >
              Return home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  // SunShade subdomains share the Hub auth cookie, so Hub can return directly
  // to the product destination. Non-SunShade preview/Pages origins cannot read
  // that cookie, so render a local sign-in flow instead of looping through Hub.
  if (isSunShadeDomain) {
    const returnUrl = `${proto}://${host}${next}`;
    redirect(getHubLoginUrl(returnUrl, host));
  }

  const isStaging = host.includes('staging') || host.includes('-stag');
  const canonicalHost = isStaging ? 'links-stag.sunshade.icu' : 'links.sunshade.icu';
  const canonicalOriginUrl = `https://${canonicalHost}/login?next=${encodeURIComponent(next)}`;

  return <LocalSignInCard nextPath={next} canonicalOriginUrl={canonicalOriginUrl} />;
}

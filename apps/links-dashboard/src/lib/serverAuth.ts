import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import { getSupabaseAuthCookieName } from './supabaseAuthCookie';

function requiredEnv(name: string): string {
  return process.env[name] || '';
}

function isSunShadeHost(host: string): boolean {
  return host === 'sunshade.icu' || host.endsWith('.sunshade.icu');
}

function isLocalHost(host: string): boolean {
  return host.includes('localhost') || host.includes('127.0.0.1');
}

export async function createAuthServerClient() {
  const cookieStore = await cookies();
  const headersList = await headers();
  const requestHost = headersList.get('host') || '';
  const forwardedHost = headersList.get('x-links-original-host') || headersList.get('x-forwarded-host') || '';
  const host = forwardedHost && isSunShadeHost(forwardedHost) ? forwardedHost : requestHost;
  const isSunShadeDomain = isSunShadeHost(host);
  const secure = process.env.NODE_ENV === 'production' && !isLocalHost(host);
  const authCookieName = getSupabaseAuthCookieName();

  return createServerClient(
    requiredEnv('NEXT_PUBLIC_SUPABASE_URL'),
    requiredEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
    {
      cookieOptions: {
        ...(authCookieName ? { name: authCookieName } : {}),
        path: '/',
        sameSite: 'lax',
        secure,
        ...(isSunShadeDomain ? { domain: '.sunshade.icu' } : {}),
      },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, {
                ...options,
                path: '/',
                sameSite: 'lax',
                secure,
                ...(isSunShadeDomain ? { domain: '.sunshade.icu' } : {}),
              })
            );
          } catch {
            // Server Components cannot mutate cookies; route handlers can.
          }
        },
      },
    }
  );
}

export function sanitizeNextPath(next: string | null, fallback = '/links'): string {
  if (!next) return fallback;
  if (next.startsWith('/') && !next.startsWith('//') && !next.includes('://') && !next.includes(String.fromCharCode(92))) return next;
  return fallback;
}

export function getHubLoginUrl(returnTo: string, host?: string): string {
  const isStaging = (host || '').includes('-stag') || (host || '').includes('staging');
  const hub = isStaging ? 'https://hub-stag.sunshade.icu' : 'https://hub.sunshade.icu';
  return `${hub}/login?redirect_to=${encodeURIComponent(returnTo)}`;
}

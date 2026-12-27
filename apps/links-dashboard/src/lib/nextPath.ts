const DUMMY_ORIGIN = 'https://links.invalid';

/**
 * Normalizes a post-login destination path and rejects cross-origin redirects,
 * protocol-relative paths, backslashes, and control-character bypasses.
 */
export function sanitizeNextPath(next: string | null | undefined, fallback = '/links'): string {
  if (!next || typeof next !== 'string') return fallback;
  // eslint-disable-next-line no-control-regex -- control characters are exactly what this sanitizer must detect
  if (/[\u0000-\u001f\u007f]/.test(next)) return fallback;
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\') || next.includes('://')) {
    return fallback;
  }

  try {
    const resolved = new URL(next, DUMMY_ORIGIN);
    if (resolved.origin !== DUMMY_ORIGIN || resolved.username || resolved.password) {
      return fallback;
    }
    if (!resolved.pathname.startsWith('/') || resolved.pathname.startsWith('//')) {
      return fallback;
    }
    return `${resolved.pathname}${resolved.search}`;
  } catch {
    return fallback;
  }
}

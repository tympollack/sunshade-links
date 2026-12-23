import { createNextSecurityHeaders } from '@digitalcanopy/security/next';
import { createSunshadeCspDirectives } from '@digitalcanopy/security';

const cspDirectives = createSunshadeCspDirectives({
  environment: 'production',
  additionalConnectSrc: ['https://*.sunshade.icu', 'wss://*.sunshade.icu'],
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    '@digitalcanopy/ui',
    '@digitalcanopy/supabase',
    '@digitalcanopy/analytics',
    '@digitalcanopy/health',
  ],
  async headers() {
    return createNextSecurityHeaders({
      environment: 'production',
      csp: cspDirectives,
      // Keep Report-Only until per-request nonce middleware authorizes Next.js inline bootstrap scripts (TASK-SEC-CSP-ROLLOUT).
      cspReportOnly: true,
      hsts: true,
    });
  },
  turbopack: {
    resolveAlias: {
      'react-native': 'react-native-web',
    },
  },
};

export default nextConfig;

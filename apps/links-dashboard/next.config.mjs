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
      cspReportOnly: process.env.SECURITY_CSP_REPORT_ONLY !== 'false',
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

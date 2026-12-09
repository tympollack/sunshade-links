/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    '@digitalcanopy/ui',
    '@digitalcanopy/supabase',
    '@digitalcanopy/analytics',
    '@digitalcanopy/health',
  ],
  turbopack: {
    resolveAlias: {
      'react-native': 'react-native-web',
    },
  },
};

export default nextConfig;

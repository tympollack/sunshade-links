'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AnalyticsProvider, useAnalytics } from '@digitalcanopy/analytics/react';

export function resolveLinksTelemetryEndpoint(): string {
  const configured = process.env.NEXT_PUBLIC_HUB_API_URL?.trim();
  if (configured) {
    return `${configured.replace(/\/$/, '')}/api/telemetry`;
  }
  const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
  if (host === 'links.sunshade.icu' || host === 'sunshade-links.pages.dev') {
    return 'https://hub.sunshade.icu/api/telemetry';
  }
  const isStaging =
    host.includes('-stag') ||
    host.includes('staging') ||
    host.endsWith('.pages.dev') ||
    host === 'localhost' ||
    host === '127.0.0.1';
  return isStaging
    ? 'https://hub-stag.sunshade.icu/api/telemetry'
    : 'https://hub.sunshade.icu/api/telemetry';
}

function LinksRoutePageview() {
  const pathname = usePathname() || '/';
  const analytics = useAnalytics();

  useEffect(() => {
    analytics.pageview(pathname);
  }, [analytics, pathname]);

  return null;
}

export function LinksTelemetryProvider({ children }: { children: React.ReactNode }) {
  const [endpoint, setEndpoint] = useState<string>(() => resolveLinksTelemetryEndpoint());

  useEffect(() => {
    setEndpoint(resolveLinksTelemetryEndpoint());
  }, []);

  return (
    <AnalyticsProvider
      appId="sunshade-links"
      endpoint={endpoint}
      batchSize={5}
      flushIntervalMs={2500}
    >
      <LinksRoutePageview />
      {children}
    </AnalyticsProvider>
  );
}

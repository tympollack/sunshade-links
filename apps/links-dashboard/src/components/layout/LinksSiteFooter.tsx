'use client';

import { useEffect, useState } from 'react';
import { SiteFooter, type FooterLink } from '@digitalcanopy/ui';
import { linksEcosystemUrlsForHostname } from '@/lib/linksEcosystem';


function linksEcosystemLinksForHostname(hostname: string): FooterLink[] {
  const urls = linksEcosystemUrlsForHostname(hostname);
  return [
    { label: 'The Digital Canopy', href: urls.digitalCanopy },
    { label: 'SunShade Hub', href: urls.hub },
    { label: 'SunShade Links', href: urls.links },
    { label: 'Public Tracker & Bounties', href: urls.tracker },
    { label: 'Documentation', href: urls.documentation },
  ];
}

const LINKS_FOOTER_THEME = {
  accentColor: '#f59e0b',
  surfaceColor: '#020617',
  textColor: '#f8fafc',
  mutedColor: '#cbd5e1',
  secondaryMutedColor: '#94a3b8',
  linkColor: '#cbd5e1',
  linkHoverColor: '#ffffff',
  activeLinkColor: '#fbbf24',
  dividerColor: 'rgba(30, 41, 59, 0.9)',
};

export function LinksSiteFooter() {
  const [currentOrigin, setCurrentOrigin] = useState<string | undefined>();
  const [ecosystemLinks, setEcosystemLinks] = useState<FooterLink[]>(() => linksEcosystemLinksForHostname(''));

  useEffect(() => {
    setCurrentOrigin(window.location.origin);
    setEcosystemLinks(linksEcosystemLinksForHostname(window.location.hostname));
  }, []);

  return (
    <SiteFooter
      currentOrigin={currentOrigin}
      variant="custom"
      theme={LINKS_FOOTER_THEME}
      ecosystemLinks={ecosystemLinks}
      brandMark={(
        <span className="text-xl font-bold tracking-tight text-slate-50">
          SunShade <span className="text-amber-400">Links</span>
        </span>
      )}
      tagline="Channel-aware short links, privacy-preserving campaign telemetry, and trust signals for community infrastructure."
      disclosureNote="Aggregate click telemetry only. No surveillance pixels or cross-site tracking."
    />
  );
}

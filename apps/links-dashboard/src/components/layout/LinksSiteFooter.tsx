'use client';

import { useEffect, useState } from 'react';
import { SiteFooter, type FooterLink } from '@digitalcanopy/ui';

const LINKS_ECOSYSTEM_LINKS: FooterLink[] = [
  { label: 'The Digital Canopy', href: 'https://www.sunshade.icu' },
  { label: 'SunShade Hub', href: 'https://hub.sunshade.icu' },
  { label: 'SunShade Links', href: 'https://links.sunshade.icu' },
  { label: 'Public Tracker & Bounties', href: 'https://track.sunshade.icu' },
  { label: 'Documentation', href: 'https://docs.sunshade.icu' },
];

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

  useEffect(() => {
    setCurrentOrigin(window.location.origin);
  }, []);

  return (
    <SiteFooter
      currentOrigin={currentOrigin}
      variant="custom"
      theme={LINKS_FOOTER_THEME}
      ecosystemLinks={LINKS_ECOSYSTEM_LINKS}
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

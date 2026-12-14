import type { ReactNode } from "react";
import "./globals.css";
import { LinksTelemetryProvider } from "../components/LinksTelemetryProvider";
import { AuthProvider } from "../components/auth/AuthProvider";
import { SiteHeader } from "../components/layout/SiteHeader";
import { LinksSiteFooter } from "../components/layout/LinksSiteFooter";

export const metadata = {
  title: "SunShade Links · links.sunshade.icu",
  description: "Universal linking, privacy-preserving telemetry, and trust verification.",
  icons: {
    icon: "/sunshade-logo.svg",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased dark">
      <body className="h-full bg-slate-950 text-slate-100 font-sans selection:bg-amber-500/30 selection:text-amber-200">
        <AuthProvider>
          <LinksTelemetryProvider>
            <div className="flex min-h-dvh flex-col">
              <SiteHeader />
              <div className="flex-1">{children}</div>
              <LinksSiteFooter />
            </div>
          </LinksTelemetryProvider>
        </AuthProvider>
      </body>
    </html>
  );
}

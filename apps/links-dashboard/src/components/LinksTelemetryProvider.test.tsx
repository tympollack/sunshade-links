import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAnalyticsClient } from "@digitalcanopy/analytics";

vi.mock("next/navigation", () => ({
  usePathname: () => "/links",
}));

import { LinksTelemetryProvider, resolveLinksTelemetryEndpoint } from "./LinksTelemetryProvider";

describe("LinksTelemetryProvider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.NEXT_PUBLIC_HUB_API_URL;
  });

  it("renders children cleanly under SSR and resolves Hub telemetry endpoint", () => {
    process.env.NEXT_PUBLIC_HUB_API_URL = "https://hub-stag.sunshade.icu/";
    expect(resolveLinksTelemetryEndpoint()).toBe("https://hub-stag.sunshade.icu/api/telemetry");

    const html = renderToStaticMarkup(
      <LinksTelemetryProvider>
        <div>Links Shell</div>
      </LinksTelemetryProvider>
    );
    expect(html).toContain("Links Shell");
  });

  it("posts cookieless pageviews via @digitalcanopy/analytics client", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202 });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const client = createAnalyticsClient({
      appId: "sunshade-links",
      endpoint: "https://hub-stag.sunshade.icu/api/telemetry",
      batchSize: 1,
    });

    expect(client.pageview("/links")).toBe(true);
    await client.teardown();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://hub-stag.sunshade.icu/api/telemetry");
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.events[0]).toMatchObject({
      name: "pageview",
      appId: "sunshade-links",
      path: "/links",
    });
  });
});

import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/authGuard";
import { isPubliclyRoutableFeedUrl } from "@/lib/feedSecurity";
import { fetchRssFeed } from "@/lib/rssSync";

export const runtime = "edge";

function errorResponse(error: string, status: number) {
  return NextResponse.json({ success: false, error }, { status });
}

export async function GET(request: NextRequest) {
  try {
    await authenticateRequest(request);
  } catch {
    return errorResponse("Unauthorized", 401);
  }

  const feedUrl = request.nextUrl.searchParams.get("url");
  if (!feedUrl) {
    return errorResponse("Missing RSS feed URL", 400);
  }

  const maxItemsParam = Number.parseInt(request.nextUrl.searchParams.get("maxItems") || "5", 10);
  const maxItems = Number.isFinite(maxItemsParam) ? Math.min(Math.max(maxItemsParam, 1), 10) : 5;
  const result = await fetchRssFeed(feedUrl, maxItems, fetch, {
    validateUrl: (url) => isPubliclyRoutableFeedUrl(url),
  });

  if (result.error) {
    const status = result.error === "Feed URL is not publicly routable" ? 400 : 502;
    return errorResponse(result.error, status);
  }

  return NextResponse.json({ success: true, data: result });
}

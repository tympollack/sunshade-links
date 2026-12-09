export const runtime = 'edge';

import { NextResponse } from 'next/server';
import { getServiceSupabase } from '../../../../../lib/supabase';

export async function GET() {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .schema('links' as any)
    .from('v_link_overview')
    .select('slug,is_active,total_clicks,trust_score')
    .limit(1000);

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  const rows = data || [];
  const activeRows = rows.filter((row: any) => row.is_active !== false);
  const campaignSlugs = new Set(activeRows.map((row: any) => row.slug));
  const totalClicks = activeRows.reduce((sum: number, row: any) => sum + Number(row.total_clicks || 0), 0);
  const scored = activeRows.filter((row: any) => typeof row.trust_score === 'number');
  const avgTrust = scored.length
    ? Math.round(scored.reduce((sum: number, row: any) => sum + row.trust_score, 0) / scored.length)
    : null;

  return NextResponse.json({
    success: true,
    data: {
      activeChannels: activeRows.length,
      activeCampaigns: campaignSlugs.size,
      totalClicks,
      avgTrustScore: avgTrust,
    },
  }, {
    headers: { 'Cache-Control': 'public, max-age=60, s-maxage=60' },
  });
}

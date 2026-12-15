import { NextResponse } from 'next/server';
import { serviceClient } from '@/lib/supabase-server';
import { configError } from '@/lib/env';
import { sessionMemberId } from '@/lib/session';
import { tokyoToday, tokyoDayRange } from '@/lib/time';

export const dynamic = 'force-dynamic';

// 自分の今日の報告のみ（他メンバーの報告は返さない）
export async function GET() {
  const err = configError();
  if (err) return NextResponse.json({ error: err }, { status: 503 });
  const memberId = await sessionMemberId();
  if (!memberId) return NextResponse.json({ error: 'ログインが必要です' }, { status: 401 });
  const { start, end } = tokyoDayRange(tokyoToday());
  const { data, error } = await serviceClient().from('reports')
    .select('id,report_type,reported_at,location_status')
    .eq('member_id', memberId).gte('reported_at', start).lt('reported_at', end).order('reported_at');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ reports: data });
}

import { NextResponse } from 'next/server';
import { serviceClient } from '@/lib/supabase-server';
import { configError } from '@/lib/env';
import { sessionMemberId } from '@/lib/session';
import { tokyoToday, tokyoDayRange } from '@/lib/time';

export const dynamic = 'force-dynamic';

// 本人情報＋紐付け現場＋今日の自分の報告状況
export async function GET() {
  const err = configError();
  if (err) return NextResponse.json({ error: err }, { status: 503 });
  const memberId = await sessionMemberId();
  if (!memberId) return NextResponse.json({ error: 'ログインが必要です' }, { status: 401 });
  const db = serviceClient();
  const { data: member, error } = await db.from('members')
    .select('id,name,site_id').eq('id', memberId).is('deleted_at', null).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!member) return NextResponse.json({ error: 'メンバーが見つかりません' }, { status: 401 });
  const { start, end } = tokyoDayRange(tokyoToday());
  const [site, reports] = await Promise.all([
    member.site_id
      ? db.from('sites').select('id,name,meeting_time,wakeup_time,memo').eq('id', member.site_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    db.from('reports').select('id,report_type,reported_at,location_status')
      .eq('member_id', memberId).gte('reported_at', start).lt('reported_at', end).order('reported_at'),
  ]);
  return NextResponse.json({ member, site: site.data, today: reports.data ?? [] });
}

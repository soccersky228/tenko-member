import { NextResponse } from 'next/server';
import { serviceClient } from '@/lib/supabase-server';
import { configError } from '@/lib/env';

export const dynamic = 'force-dynamic';

// 名前選択用：id・name・site_id のみ（削除済みは含めない）
export async function GET() {
  const err = configError();
  if (err) return NextResponse.json({ error: err }, { status: 503 });
  const { data, error } = await serviceClient().from('members')
    .select('id,name,site_id').is('deleted_at', null).order('created_at');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ members: data });
}

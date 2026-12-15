import { NextResponse } from 'next/server';
import { serviceClient } from '@/lib/supabase-server';
import { configError } from '@/lib/env';

export const dynamic = 'force-dynamic';

export async function GET() {
  const err = configError();
  if (err) return NextResponse.json({ error: err }, { status: 503 });
  const { data, error } = await serviceClient().from('sites')
    .select('id,name,meeting_time,wakeup_time,memo').is('deleted_at', null).order('created_at');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ sites: data });
}

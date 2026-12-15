import { NextRequest, NextResponse } from 'next/server';
import { serviceClient } from '@/lib/supabase-server';
import { configError } from '@/lib/env';
import { verifyPin } from '@/lib/pin';
import { setSession, clearSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

// PIN試行の簡易制限（ベストエフォート）
const attempts = new Map<string, { count: number; lockedUntil: number }>();

export async function POST(req: NextRequest) {
  const err = configError();
  if (err) return NextResponse.json({ error: err }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const memberId = String(body.member_id ?? '');
  const pin = String(body.pin ?? '');
  if (!memberId || !pin) return NextResponse.json({ error: '名前とPINを入力してください' }, { status: 400 });
  const now = Date.now();
  const rec = attempts.get(memberId);
  if (rec && rec.lockedUntil > now) {
    return NextResponse.json({ error: 'PINの入力ミスが続いたため、しばらく待ってから試してください' }, { status: 429 });
  }
  const { data: member, error } = await serviceClient().from('members')
    .select('id,name,site_id,pin_hash').eq('id', memberId).is('deleted_at', null).maybeSingle();
  if (error) {
    const hint = error.message.includes('pin_hash') ? '（supabase/追加スキーマ.sql をSupabaseで実行してください）' : '';
    return NextResponse.json({ error: error.message + hint }, { status: 500 });
  }
  if (!member || !verifyPin(pin, member.pin_hash)) {
    const next = { count: (rec?.count ?? 0) + 1, lockedUntil: 0 };
    if (next.count >= 5) { next.lockedUntil = now + 5 * 60 * 1000; next.count = 0; }
    attempts.set(memberId, next);
    return NextResponse.json({ error: member && !member.pin_hash ? 'PINが未設定です。管理者にPINの設定を依頼してください' : 'PINが違います' }, { status: 401 });
  }
  attempts.delete(memberId);
  await setSession(member.id);
  return NextResponse.json({ member: { id: member.id, name: member.name, site_id: member.site_id } });
}

export async function DELETE() {
  await clearSession();
  return NextResponse.json({ ok: true });
}

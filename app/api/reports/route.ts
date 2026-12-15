import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { serviceClient } from '@/lib/supabase-server';
import { configError } from '@/lib/env';
import { sessionMemberId } from '@/lib/session';
import { tokyoToday } from '@/lib/time';

export const dynamic = 'force-dynamic';

// 報告送信（multipart/form-data）
// 本人はセッションCookieから確定する。クライアントのmember_idは信用しない。
export async function POST(req: NextRequest) {
  const err = configError();
  if (err) return NextResponse.json({ error: err }, { status: 503 });
  const memberId = await sessionMemberId();
  if (!memberId) return NextResponse.json({ error: 'ログインが必要です。名前とPINで入り直してください' }, { status: 401 });
  const db = serviceClient();
  const { data: member, error: memberError } = await db.from('members')
    .select('id,site_id').eq('id', memberId).is('deleted_at', null).maybeSingle();
  if (memberError) return NextResponse.json({ error: memberError.message }, { status: 500 });
  if (!member) return NextResponse.json({ error: 'メンバーが見つかりません' }, { status: 401 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: '送信形式が不正です' }, { status: 400 });
  const reportType = String(form.get('report_type') ?? '');
  if (reportType !== 'wakeup' && reportType !== 'arrival') {
    return NextResponse.json({ error: '報告種別が不正です' }, { status: 400 });
  }
  const idempotencyKey = String(form.get('idempotency_key') ?? '') || null;

  // 二重送信防止：同じidempotency_keyの報告があればそれを返す
  if (idempotencyKey) {
    const { data: existing } = await db.from('reports').select('*').eq('idempotency_key', idempotencyKey).maybeSingle();
    if (existing) return NextResponse.json({ report: existing, duplicated: true });
  }

  // 報告日時：最初にボタンを押した日時（再送時も保持）。未来日時はサーバー時刻に丸める。
  let reportedAt = new Date(String(form.get('reported_at') ?? ''));
  if (isNaN(reportedAt.getTime()) || reportedAt.getTime() > Date.now() + 5 * 60 * 1000) reportedAt = new Date();

  let photoPath: string | null = null;
  let latitude: number | null = null;
  let longitude: number | null = null;
  let locationStatus = 'not_required';

  if (reportType === 'arrival') {
    const photo = form.get('photo');
    if (!(photo instanceof File) || photo.size === 0) {
      return NextResponse.json({ error: '到着報告には写真が必要です' }, { status: 400 });
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) {
      return NextResponse.json({ error: '写真はJPEG/PNG/WebPで送ってください' }, { status: 400 });
    }
    if (photo.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: '写真が大きすぎます（10MBまで）' }, { status: 400 });
    }
    locationStatus = String(form.get('location_status') ?? 'failed');
    if (!['acquired', 'denied', 'failed'].includes(locationStatus)) locationStatus = 'failed';
    if (locationStatus === 'acquired') {
      latitude = Number(form.get('latitude'));
      longitude = Number(form.get('longitude'));
      if (!isFinite(latitude) || !isFinite(longitude)) { latitude = null; longitude = null; locationStatus = 'failed'; }
    }
    const ext = photo.type === 'image/png' ? 'png' : photo.type === 'image/webp' ? 'webp' : 'jpg';
    photoPath = `${memberId}/${tokyoToday()}/${randomUUID()}.${ext}`;
    const { error: uploadError } = await db.storage.from('arrival-photos')
      .upload(photoPath, photo, { contentType: photo.type, upsert: false });
    if (uploadError) return NextResponse.json({ error: `写真の保存に失敗しました: ${uploadError.message}` }, { status: 500 });
  }

  const { data, error } = await db.from('reports').insert({
    member_id: memberId,
    site_id: member.site_id,
    report_type: reportType,
    reported_at: reportedAt.toISOString(),
    photo_url: photoPath, // object pathを保存（公開URLではない）
    latitude, longitude,
    location_status: locationStatus,
    idempotency_key: idempotencyKey,
  }).select('*').single();
  if (error) {
    if (photoPath) await db.storage.from('arrival-photos').remove([photoPath]);
    if (idempotencyKey && error.message.includes('idempotency')) {
      const { data: existing } = await db.from('reports').select('*').eq('idempotency_key', idempotencyKey).maybeSingle();
      if (existing) return NextResponse.json({ report: existing, duplicated: true });
    }
    const hint = error.message.includes('idempotency_key') ? '（supabase/追加スキーマ.sql をSupabaseで実行してください）' : '';
    return NextResponse.json({ error: error.message + hint }, { status: 500 });
  }
  return NextResponse.json({ report: data }, { status: 201 });
}

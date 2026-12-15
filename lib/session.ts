import { createHmac, createHash, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { supabaseEnv } from './env';

// PIN確認後に発行する本人確認セッション（httpOnly Cookie、HMAC署名付き）
// サーバーはCookieからメンバーを確定し、クライアントが送るmember_idは信用しない。
const COOKIE = 'tenko_member_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30日

function key() {
  const { secret } = supabaseEnv();
  return createHash('sha256').update(`tenko-session:${secret ?? ''}`).digest();
}
function sign(payload: string) {
  return createHmac('sha256', key()).update(payload).digest('base64url');
}
export async function setSession(memberId: string) {
  const payload = Buffer.from(JSON.stringify({ member_id: memberId, exp: Date.now() + MAX_AGE * 1000 })).toString('base64url');
  const store = await cookies();
  store.set(COOKIE, `${payload}.${sign(payload)}`, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: MAX_AGE, secure: process.env.NODE_ENV === 'production' });
}
export async function clearSession() {
  const store = await cookies();
  store.delete(COOKIE);
}
export async function sessionMemberId(): Promise<string | null> {
  const store = await cookies();
  const raw = store.get(COOKIE)?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!data.member_id || data.exp < Date.now()) return null;
    return data.member_id as string;
  } catch { return null; }
}

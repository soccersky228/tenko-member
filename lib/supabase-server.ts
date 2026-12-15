import { createClient } from '@supabase/supabase-js';
import { supabaseEnv } from './env';

// 秘密キーを使うサーバー専用クライアント。ブラウザからは絶対にimportしない。
export function serviceClient() {
  const { url, secret } = supabaseEnv();
  if (!url || !secret) throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY が未設定です');
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

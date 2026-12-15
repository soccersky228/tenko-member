export function supabaseEnv() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishable = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return { url, publishable, secret };
}
export function configError() {
  const { url, publishable, secret } = supabaseEnv();
  const missing = [
    !url && 'SUPABASE_URL',
    !publishable && 'SUPABASE_PUBLISHABLE_KEY',
    !secret && 'SUPABASE_SECRET_KEY',
  ].filter(Boolean);
  return missing.length ? `サーバー設定が未完了です。環境変数 ${missing.join(' / ')} を設定してください。` : null;
}

-- 現場点呼アプリ 追加スキーマ（Supabase SQL Editorで1回実行してください）
-- 1) メンバーPINのハッシュ保存用カラム
alter table public.members add column if not exists pin_hash text;
-- 2) 二重送信防止（idempotency key）
alter table public.reports add column if not exists idempotency_key text;
create unique index if not exists reports_idempotency_key_idx
  on public.reports(idempotency_key) where idempotency_key is not null;
-- 3) サーバー（service_role）だけが読み書きできる許可（実行済みでも害なし）
grant all on public.sites, public.members, public.reports to service_role;
-- anon / authenticated への直接アクセス拒否は維持する（RLSは緩めない）
revoke all on public.sites, public.members, public.reports from anon, authenticated;

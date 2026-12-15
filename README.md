# 現場点呼アプリ メンバー用

現場メンバー各自がスマホから起床報告・到着報告を送るNext.jsアプリ。管理者用アプリ（tenko-admin）とは別々にデプロイし、Supabase（DB・写真ストレージ）だけを共有する。管理系機能は含まない。

## 機能
- 名前選択 → PIN入力で本人確認（PINは管理者が管理者用アプリで設定。ハッシュ保存、試行回数制限あり）
- ホーム：今日の自分の起床／到着状況、紐付け現場・集合時刻を表示
- 起床報告：ボタン1つ（写真・位置情報なし）
- 到着報告：写真必須（撮影→プレビュー→撮り直し可、長辺1600pxに圧縮）、GPS取得を試み、許可なし／失敗時はその旨を記録して送信可
- 二重送信防止（idempotency key）、送信失敗時は端末に保存して再送可能（報告日時は最初に押した日時を保持）
- 同日再送は上書きせず履歴として追加（管理者ボードには最初の時刻が表示される）
- 他メンバーの報告は取得できない（本人の今日の報告のみ）

## 事前に必要なSupabase設定
1. 初期スキーマ（sites / members / reports、RLS有効、arrival-photosバケット）実行済みであること
2. `supabase/追加スキーマ.sql` をSQL Editorで実行（PINハッシュ用カラム、二重送信防止カラム、service_roleへのgrant）
3. 管理者用アプリで現場・メンバーを登録し、各メンバーにPINを設定して本人に伝える

## 環境変数（Vercelの Settings → Environment Variables に設定）

| 名前 | 内容 |
| --- | --- |
| `SUPABASE_URL` | `https://zoybyocgvtfdlpcsagai.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | Supabaseの公開キー（`sb_publishable_...`） |
| `SUPABASE_SECRET_KEY` | Supabaseの秘密キー（`sb_secret_...`）。サーバー側だけ。絶対に公開しない |

ローカル開発では `.env.local` に同じ名前で書く（`.env.example` 参照。`.env.local` はgit管理外）。

## Vercelへのデプロイ
1. このフォルダをGitHubリポジトリにpushする（またはVercel CLIで直接デプロイ）
2. Vercelで「Add New → Project」からリポジトリをImport（FrameworkはNext.jsが自動検出される）
3. 上記の環境変数3つを設定してDeploy（カメラ・位置情報にはHTTPS必須。VercelのURLはHTTPS）
4. 発行されたURLをメンバーに共有し、ホーム画面に追加してもらう（PWA対応）

## ローカル開発
```bash
npm install
cp .env.example .env.local  # 値を埋める
npm run dev
```

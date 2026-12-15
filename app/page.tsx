'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fmtTime, fmtDateTime } from '@/lib/time';

type Member = { id: string; name: string; site_id: string | null };
type Site = { id: string; name: string; meeting_time: string | null; wakeup_time: string | null; memo: string | null };
type TodayReport = { id: string; report_type: 'wakeup' | 'arrival'; reported_at: string; location_status: string };
type Pending = {
  report_type: 'wakeup' | 'arrival'; reported_at: string; idempotency_key: string;
  photo_data_url?: string; latitude?: number | null; longitude?: number | null; location_status?: string;
};
const PENDING_KEY = 'tenko_pending_report';
const MEMBER_KEY = 'tenko_member_id';

async function apiJson(path: string, init?: RequestInit) {
  const res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `エラー (${res.status})`);
  return data;
}
const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : '—');

function dataUrlToFile(dataUrl: string): File {
  const [head, b64] = dataUrl.split(',');
  const type = /data:(.*?);/.exec(head)?.[1] || 'image/jpeg';
  const bin = atob(b64); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], 'arrival.jpg', { type });
}

// 写真を長辺1600px・JPEGに圧縮
async function compressPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally { URL.revokeObjectURL(url); }
}

export default function MemberPage() {
  const [screen, setScreen] = useState<'loading' | 'select' | 'pin' | 'home' | 'arrival' | 'done'>('loading');
  const [members, setMembers] = useState<Member[]>([]);
  const [selected, setSelected] = useState<Member | null>(null);
  const [pin, setPin] = useState('');
  const [me, setMe] = useState<{ member: Member; site: Site | null; today: TodayReport[] } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [doneInfo, setDoneInfo] = useState<{ type: string; at: string; photo?: string; location?: string } | null>(null);
  // 到着報告
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [locState, setLocState] = useState<'idle' | 'getting' | 'acquired' | 'denied' | 'failed'>('idle');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadMe = useCallback(async () => {
    const d = await apiJson('/api/me');
    setMe(d); setScreen('home');
    return d;
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem(PENDING_KEY);
    if (saved) { try { setPending(JSON.parse(saved)); } catch {} }
    (async () => {
      try { await loadMe(); return; } catch {}
      try {
        const d = await apiJson('/api/members');
        setMembers(d.members);
        const savedId = localStorage.getItem(MEMBER_KEY);
        const found = d.members.find((m: Member) => m.id === savedId);
        if (found) { setSelected(found); setScreen('pin'); } else setScreen('select');
      } catch (e: any) { setError(e.message); setScreen('select'); }
    })();
  }, [loadMe]);

  async function login() {
    if (!selected) return;
    setBusy(true); setError('');
    try {
      await apiJson('/api/login', { method: 'POST', body: JSON.stringify({ member_id: selected.id, pin }) });
      localStorage.setItem(MEMBER_KEY, selected.id);
      setPin('');
      await loadMe();
    } catch (e: any) { setError(e.message); }
    setBusy(false);
  }

  async function sendReport(p: Pending): Promise<void> {
    const form = new FormData();
    form.set('report_type', p.report_type);
    form.set('reported_at', p.reported_at);
    form.set('idempotency_key', p.idempotency_key);
    if (p.report_type === 'arrival') {
      form.set('photo', dataUrlToFile(p.photo_data_url!));
      form.set('location_status', p.location_status ?? 'failed');
      if (p.latitude != null && p.longitude != null) {
        form.set('latitude', String(p.latitude));
        form.set('longitude', String(p.longitude));
      }
    }
    const res = await fetch('/api/reports', { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `送信に失敗しました (${res.status})`);
  }

  // 送信失敗時は端末に保存して再送できるようにする
  async function submit(p: Pending) {
    setBusy(true); setError('');
    try {
      await sendReport(p);
      localStorage.removeItem(PENDING_KEY); setPending(null);
      setDoneInfo({ type: p.report_type, at: p.reported_at, photo: p.photo_data_url, location: p.location_status });
      setScreen('done');
      loadMe().catch(() => {});
    } catch (e: any) {
      localStorage.setItem(PENDING_KEY, JSON.stringify(p)); setPending(p);
      setError(`送信できませんでした。通信を確認して「再送する」を押してください。（${e.message}）`);
      setScreen('home');
    }
    setBusy(false);
  }

  function wakeup() {
    const already = me?.today.some((r) => r.report_type === 'wakeup');
    if (already && !confirm('今日の起床報告は送信済みです。もう一度送信しますか？')) return;
    submit({ report_type: 'wakeup', reported_at: new Date().toISOString(), idempotency_key: crypto.randomUUID() });
  }

  function getLocation() {
    if (!navigator.geolocation) { setLocState('failed'); return; }
    setLocState('getting');
    navigator.geolocation.getCurrentPosition(
      (pos) => { setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setLocState('acquired'); },
      (err) => setLocState(err.code === err.PERMISSION_DENIED ? 'denied' : 'failed'),
      { timeout: 15000, maximumAge: 60000 },
    );
  }
  function openArrival() {
    const already = me?.today.some((r) => r.report_type === 'arrival');
    if (already && !confirm('今日の到着報告は送信済みです。もう一度送信しますか？')) return;
    setPhotoDataUrl(null); setCoords(null); setLocState('idle'); setError('');
    setScreen('arrival');
    getLocation();
  }
  async function onPhoto(file: File | undefined) {
    if (!file) return;
    try { setPhotoDataUrl(await compressPhoto(file)); }
    catch { setError('写真を読み込めませんでした。撮り直してください。'); }
  }
  function submitArrival() {
    if (!photoDataUrl) return;
    submit({
      report_type: 'arrival', reported_at: new Date().toISOString(), idempotency_key: crypto.randomUUID(),
      photo_data_url: photoDataUrl,
      latitude: locState === 'acquired' ? coords?.lat ?? null : null,
      longitude: locState === 'acquired' ? coords?.lng ?? null : null,
      location_status: locState === 'acquired' ? 'acquired' : locState === 'denied' ? 'denied' : 'failed',
    });
  }

  const todayFirst = (type: string) => me?.today.find((r) => r.report_type === type);

  return (
    <main className="shell">
      <div className="top"><div className="brand">現場点呼 メンバー用</div></div>
      {error && <div className="error">{error}</div>}
      {pending && screen === 'home' && (
        <div className="notice">
          未送信の{pending.report_type === 'wakeup' ? '起床' : '到着'}報告があります（{fmtDateTime(pending.reported_at)}）。
          <div style={{ height: 10 }} />
          <button className="btn block" disabled={busy} onClick={() => submit(pending)}>再送する</button>
        </div>
      )}

      {screen === 'loading' && <p className="muted">読み込み中…</p>}

      {screen === 'select' && (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>自分の名前を選んでください</h2>
          {members.length === 0 && <p className="muted">メンバーが登録されていません。管理者に確認してください。</p>}
          <div style={{ display: 'grid', gap: 10 }}>
            {members.map((m) => (
              <button key={m.id} className="btn secondary" style={{ minHeight: 64, fontSize: 18 }}
                onClick={() => { setSelected(m); setPin(''); setError(''); setScreen('pin'); }}>{m.name}</button>
            ))}
          </div>
        </section>
      )}

      {screen === 'pin' && selected && (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>{selected.name} さん</h2>
          <label className="label">PINを入力してください</label>
          <input className="field" inputMode="numeric" type="password" autoComplete="off"
            style={{ fontSize: 24, textAlign: 'center', letterSpacing: 8 }}
            value={pin} onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 8))} />
          <div style={{ height: 14 }} />
          <button className="btn block bigbtn" disabled={busy || pin.length < 4} onClick={login}>{busy ? '確認中…' : '入る'}</button>
          <div style={{ height: 10 }} />
          <button className="btn ghost block" onClick={() => { localStorage.removeItem(MEMBER_KEY); setScreen('select'); }}>名前を選び直す</button>
        </section>
      )}

      {screen === 'home' && me && (
        <>
          <section className="panel">
            <h2 style={{ margin: '0 0 4px' }}>{me.member.name} さん</h2>
            {me.site
              ? <p className="muted" style={{ margin: 0 }}>{me.site.name} ／ 起床目安 {hhmm(me.site.wakeup_time)} ／ 集合 {hhmm(me.site.meeting_time)}{me.site.memo ? ` ／ ${me.site.memo}` : ''}</p>
              : <p className="muted" style={{ margin: 0 }}>現場は未割り当てです</p>}
            <div className="row"><span>起床報告</span>{todayFirst('wakeup')
              ? <span className="badge ok">{fmtTime(todayFirst('wakeup')!.reported_at)} 報告済み</span>
              : <span className="badge warn">未報告</span>}</div>
            <div className="row"><span>到着報告</span>{todayFirst('arrival')
              ? <span className="badge ok">{fmtTime(todayFirst('arrival')!.reported_at)} 報告済み</span>
              : <span className="badge warn">未報告</span>}</div>
          </section>
          <button className="btn bigbtn" disabled={busy} onClick={wakeup}>起床報告</button>
          <div style={{ height: 14 }} />
          <button className="btn bigbtn" style={{ background: '#16a34a' }} disabled={busy} onClick={openArrival}>到着報告</button>
          <div style={{ height: 14 }} />
          <button className="btn ghost block" onClick={async () => { await fetch('/api/login', { method: 'DELETE' }); localStorage.removeItem(MEMBER_KEY); setMe(null); const d = await apiJson('/api/members').catch(() => ({ members: [] })); setMembers(d.members); setScreen('select'); }}>別のメンバーに切り替える</button>
        </>
      )}

      {screen === 'arrival' && (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>到着報告</h2>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden
            onChange={(e) => onPhoto(e.target.files?.[0])} />
          {photoDataUrl
            ? <>
                <img className="preview" src={photoDataUrl} alt="到着写真" />
                <div style={{ height: 10 }} />
                <button className="btn secondary block" onClick={() => fileRef.current?.click()}>撮り直す</button>
              </>
            : <button className="btn bigbtn" onClick={() => fileRef.current?.click()}>写真を撮る</button>}
          <div style={{ height: 16 }} />
          <p style={{ margin: '0 0 8px', fontWeight: 700 }}>位置情報：
            {locState === 'getting' && '取得中…'}
            {locState === 'acquired' && <span className="badge ok">取得済み</span>}
            {locState === 'denied' && <span className="badge warn">許可されませんでした（位置情報なしで送信されます）</span>}
            {locState === 'failed' && <span className="badge warn">取得できませんでした（位置情報なしで送信されます）</span>}
            {locState === 'idle' && '未取得'}
          </p>
          {(locState === 'denied' || locState === 'failed') &&
            <button className="btn secondary block" onClick={getLocation}>位置情報をもう一度取得</button>}
          <div style={{ height: 16 }} />
          <button className="btn bigbtn" style={{ background: '#16a34a' }} disabled={!photoDataUrl || busy} onClick={submitArrival}>
            {busy ? '送信中…' : '送信'}
          </button>
          <div style={{ height: 10 }} />
          <button className="btn ghost block" disabled={busy} onClick={() => setScreen('home')}>戻る</button>
        </section>
      )}

      {screen === 'done' && doneInfo && (
        <section className="panel" style={{ textAlign: 'center' }}>
          <h2 style={{ marginTop: 0 }}>{doneInfo.type === 'wakeup' ? '起床報告' : '到着報告'}を受け付けました</h2>
          <p className="muted">{fmtDateTime(doneInfo.at)}</p>
          {doneInfo.photo && <img className="preview" src={doneInfo.photo} alt="送信した写真" />}
          {doneInfo.type === 'arrival' && <p className="muted">位置情報：{doneInfo.location === 'acquired' ? '取得済み' : 'なしで送信しました'}</p>}
          <div style={{ height: 12 }} />
          <button className="btn block bigbtn" onClick={() => setScreen('home')}>ホームへ戻る</button>
        </section>
      )}
    </main>
  );
}

import { useState } from 'react';
import { sendLoginEmail, setEmailEnabled, signOut, syncNow, useSync, verifyCode } from '../lib/sync';

const STATUS: Record<string, string> = {
  idle: '동기화됨',
  syncing: '동기화 중…',
  error: '동기화 오류',
  offline: '오프라인 — 연결되면 동기화',
};

/** 설정 → 계정과 동기화 */
export function Account() {
  const s = useSync();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(koError((e as Error).message));
    } finally {
      setBusy(false);
    }
  };

  if (s.status === 'off') {
    return (
      <p className="muted">
        지금은 회원가입 없이 이 기기 브라우저에만 저장돼요. 서버(Supabase)를 연결하면 이메일로 로그인해 기기 간 동기화와 할 일 이메일 알림을 쓸 수 있어요.
      </p>
    );
  }

  if (!s.user) {
    return (
      <div className="form">
        <p className="muted">이메일로 로그인하면 이 기기의 데이터가 계정에 올라가고, 다른 기기와 동기화돼요. 비밀번호는 없어요.</p>
        {!sentTo ? (
          <form className="quick-add" onSubmit={(e) => { e.preventDefault(); void run(async () => { await sendLoginEmail(email.trim()); setSentTo(email.trim()); }); }}>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" aria-label="이메일" autoComplete="email" />
            <button className="btn-primary sm" disabled={busy || !email.includes('@')}>{busy ? '보내는 중' : '로그인 메일 받기'}</button>
          </form>
        ) : (
          <>
            <p><strong>{sentTo}</strong>로 메일을 보냈어요. 메일의 <strong>Sign in</strong> 링크를 이 브라우저에서 눌러 주세요. 메일에 숫자 코드가 있다면 아래에 입력해도 돼요.</p>
            <form className="quick-add" onSubmit={(e) => { e.preventDefault(); void run(() => verifyCode(sentTo, code.trim())); }}>
              <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="인증 코드" aria-label="인증 코드" />
              <button className="btn-primary sm" disabled={busy || code.trim().length < 6 || code.trim().length > 10}>확인</button>
            </form>
            <button className="btn-text" onClick={() => { setSentTo(null); setCode(''); }}>다른 이메일로</button>
          </>
        )}
        {err && <p className="error-text">{err}</p>}
      </div>
    );
  }

  return (
    <div className="form">
      <div className="setting-row">
        <span>
          <strong>{s.user.email}</strong>
          <br />
          <small className={s.status === 'error' ? 'error-text' : 'muted'}>
            {STATUS[s.status] ?? ''}
            {s.status === 'idle' && s.lastSync ? ` · ${new Date(s.lastSync).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}` : ''}
            {s.status === 'error' && s.error ? ` — ${s.error}` : ''}
          </small>
        </span>
        <button className="btn-secondary" onClick={() => void syncNow()} disabled={s.status === 'syncing'}>지금 동기화</button>
      </div>
      <label className="setting-row">
        <span>
          할 일 이메일 알림
          <br />
          <small className="muted">할 일 알림에서 "이메일로도 받기"를 켠 항목을 앱이 닫혀 있어도 메일로 보내요 · 시간대 {s.timezone}</small>
        </span>
        <span className="toggle">
          <input type="checkbox" checked={s.emailEnabled} onChange={(e) => void setEmailEnabled(e.target.checked)} />
          <span />
        </span>
      </label>
      <div className="setting-row">
        <span className="muted small">로그아웃해도 이 기기의 데이터는 남아요.</span>
        <button className="btn-text" onClick={() => void run(signOut)} disabled={busy}>로그아웃</button>
      </div>
      {err && <p className="error-text">{err}</p>}
    </div>
  );
}

function koError(m: string) {
  if (/rate limit|security purposes/i.test(m)) return '잠시 후 다시 시도해 주세요. (메일 발송 횟수 제한)';
  if (/expired|invalid/i.test(m)) return '코드가 맞지 않거나 만료됐어요. 메일을 다시 받아 주세요.';
  if (/fetch|network/i.test(m)) return '서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.';
  return m;
}

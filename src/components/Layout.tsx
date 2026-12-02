import { useEffect, useState, type ReactNode } from 'react';
import { go } from '../hooks/engine';
import { useNow } from '../hooks/engine';
import { useData } from '../store/data';
import { elapsedMs, remainingMs, useTimer } from '../store/timer';
import { clock } from '../lib/time';
import { dismissToast, subscribeToasts } from '../lib/notify';
import { Icon } from './ui';

export const NAV = [
  { id: 'today', label: '오늘', icon: 'today' },
  { id: 'scheduler', label: '스케줄러', short: '일정', icon: 'calendar' },
  { id: 'timer', label: '타이머', icon: 'timer' },
  { id: 'timetable', label: '시간표', icon: 'grid' },
  { id: 'alarms', label: '알림', icon: 'bell' },
  { id: 'stats', label: '통계·회고', short: '통계', icon: 'chart' },
] as const;

export function Layout({ page, children }: { page: string; children: ReactNode }) {
  return (
    <div className="app">
      <aside className="sidebar" aria-label="주 메뉴">
        <a className="brand" href="#/today">
          <span className="brand-mark" aria-hidden="true" />
          스터디 플래너
        </a>
        <nav>
          {NAV.map((n) => (
            <a key={n.id} href={`#/${n.id}`} className={page === n.id ? 'active' : ''} aria-current={page === n.id ? 'page' : undefined}>
              <Icon name={n.icon} />
              {n.label}
            </a>
          ))}
        </nav>
        <a href="#/settings" className={`nav-settings ${page === 'settings' ? 'active' : ''}`}>
          <Icon name="gear" />설정
        </a>
      </aside>

      <header className="mobile-top">
        <a className="brand" href="#/today"><span className="brand-mark" aria-hidden="true" />스터디 플래너</a>
        <button className="icon-btn" onClick={() => go('settings')} aria-label="설정"><Icon name="gear" /></button>
      </header>

      <main className="main">{children}</main>

      {page !== 'timer' && <MiniTimerBar />}

      <nav className="tabbar" aria-label="주 메뉴">
        {NAV.map((n) => (
          <a key={n.id} href={`#/${n.id}`} className={page === n.id ? 'active' : ''} aria-current={page === n.id ? 'page' : undefined}>
            <Icon name={n.icon} size={22} />
            <span>{'short' in n ? n.short : n.label}</span>
          </a>
        ))}
      </nav>
      <Toasts />
    </div>
  );
}

/** 진행 중인 세션을 모든 화면 하단에 표시 */
function MiniTimerBar() {
  const t = useTimer();
  const task = useData((s) => s.tasks.find((x) => x.id === t.taskId));
  const subject = useData((s) => s.subjects.find((x) => x.id === t.subjectId));
  const now = useNow(1000);
  if (!t.active) return null;
  const rem = remainingMs(t, now);
  const shown = rem == null ? elapsedMs(t, now) : rem;
  const label = t.phase === 'break' ? '휴식' : task?.title ?? subject?.name ?? '집중';
  const progress = t.targetMs ? Math.min(1, elapsedMs(t, now) / t.targetMs) : 0;
  return (
    <div className={`mini-timer ${t.phase}`} role="status" aria-live="off">
      <div className="mini-progress" style={{ transform: `scaleX(${progress})` }} />
      <button className="mini-main" onClick={() => go('timer')} aria-label="타이머 화면 열기">
        <span className="mini-dot" style={{ background: t.phase === 'break' ? 'var(--green)' : subject?.color ?? 'var(--primary)' }} />
        <span className="mini-text">
          <span className="mini-label">{label}</span>
          <span className="mini-sub">{t.startedAt ? (t.phase === 'break' ? '휴식 중' : '집중 중') : '일시정지'}{rem != null ? ' · 남은 시간' : ' · 경과'}</span>
        </span>
        <span className="mini-clock tabular">{clock(shown)}</span>
      </button>
      {t.startedAt ? (
        <button className="round-btn" onClick={t.pause} aria-label="일시정지"><Icon name="pause" size={18} /></button>
      ) : (
        <button className="round-btn" onClick={t.resume} aria-label="계속"><Icon name="play" size={18} /></button>
      )}
      <button className="round-btn ghost" onClick={t.stop} aria-label="종료하고 기록"><Icon name="stop" size={16} /></button>
    </div>
  );
}

function Toasts() {
  const [items, setItems] = useState<{ id: number; title: string; body: string }[]>([]);
  useEffect(() => subscribeToasts(setItems), []);
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="toast">
          <Icon name="bell" size={18} />
          <div>
            <strong>{t.title}</strong>
            {t.body && <p>{t.body}</p>}
          </div>
          <button className="icon-btn" onClick={() => dismissToast(t.id)} aria-label="닫기"><Icon name="x" size={16} /></button>
        </div>
      ))}
    </div>
  );
}

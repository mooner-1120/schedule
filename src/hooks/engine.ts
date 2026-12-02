import { useEffect, useState, useSyncExternalStore } from 'react';
import { useData } from '../store/data';
import { useTimer } from '../store/timer';
import { alertsBetween } from '../lib/alerts';
import { alertUser } from '../lib/notify';
import { durationLabel } from '../lib/time';

/** 화면 표시용 현재 시각. 계산은 항상 Date.now() 기준이라 틱이 늦어도 값은 정확하다 */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    const vis = () => setNow(Date.now());
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [intervalMs]);
  return now;
}

/** 타이머 목표 도달 감지 → 세션 기록 + 종료 알림(소리·진동) */
export function useTimerEngine() {
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const s = useTimer.getState();
      if (!s.active || !s.startedAt || s.targetMs == null) return;
      const remain = s.targetMs - (s.elapsedBefore + Date.now() - s.startedAt);
      if (remain <= 0) {
        const finished = useTimer.getState().complete();
        if (!finished) return;
        const st = useData.getState().settings;
        const after = useTimer.getState();
        if (finished === 'focus') {
          const task = useData.getState().tasks.find((t) => t.id === s.taskId);
          alertUser(
            '집중 시간이 끝났어요',
            `${task ? `${task.title} · ` : ''}${durationLabel(s.targetMs / 60000)} 기록됨${after.active ? ` · ${durationLabel((after.targetMs ?? 0) / 60000)} 휴식 시작` : ''}`,
            'timer',
          );
        } else {
          alertUser('휴식 끝', `다시 ${st.focusMin}분 집중을 시작해 볼까요?`, 'timer');
        }
      } else {
        // 다음 종료 시각에 맞춰 한 번 더 확인 (백그라운드에선 브라우저가 늦출 수 있으나 기록은 시각 기준)
        clearTimeout(timeout);
        timeout = setTimeout(check, Math.min(remain + 30, 60_000));
      }
    };
    const id = setInterval(check, 1000);
    const unsub = useTimer.subscribe(check);
    document.addEventListener('visibilitychange', check);
    check();
    return () => {
      clearInterval(id);
      clearTimeout(timeout);
      unsub();
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
}

/**
 * 앱이 열려 있는 동안 일정·할 일·반복 알림을 울린다.
 * 앱이 닫힌 상태의 알림은 서버 예약 푸시가 필요하다(백엔드 연동 단계).
 */
export function useReminderEngine() {
  useEffect(() => {
    let last = Date.now() - 60_000;
    const tick = () => {
      const now = Date.now();
      const st = useData.getState();
      // 잠깐 꺼져 있던 경우 최대 10분 전까지 놓친 알림은 보여 준다
      const from = Math.max(last, now - 10 * 60_000);
      const due = alertsBetween(st, from, now).filter((a) => !st.fired[a.key]);
      if (due.length) {
        st.markFired(due.map((a) => a.key));
        for (const a of due) alertUser(a.title, a.body, a.key);
      }
      last = now;
    };
    const id = setInterval(tick, 15_000);
    document.addEventListener('visibilitychange', tick);
    tick();
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
}

/* ---- 해시 라우터 ---- */
const subscribeHash = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};
export function useRoute() {
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => '');
  const path = hash.replace(/^#\/?/, '');
  const [page, ...rest] = path.split('/');
  return { page: page || 'today', params: rest };
}
export const go = (path: string) => {
  window.location.hash = `/${path}`;
};

/* ---- 테마 ---- */
export function useThemeEffect() {
  const theme = useData((s) => s.settings.theme);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
  }, [theme]);
}

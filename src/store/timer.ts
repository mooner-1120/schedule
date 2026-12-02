import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ID, SessionType } from '../types';
import { useData } from './data';

/**
 * 타이머는 1초마다 숫자를 더하지 않는다.
 * 시작 시각(startedAt)을 저장하고 현재 시각과의 차이로 경과 시간을 계산한다.
 * → 백그라운드 탭 지연, 새로고침, 탭 종료 후 재방문에도 오차가 생기지 않는다.
 */

export type TimerMode = 'pomodoro' | 'stopwatch' | 'countdown';

export interface TimerState {
  mode: TimerMode;
  phase: SessionType;
  /** 진행 중이면 현재 구간 시작 시각(ms) */
  startedAt: number | null;
  /** 일시정지 전까지 누적된 시간(ms) */
  elapsedBefore: number;
  /** 목표 시간(ms). 스톱워치는 null */
  targetMs: number | null;
  /** 시작 버튼을 누른 상태(일시정지 포함) */
  active: boolean;
  taskId?: ID;
  subjectId?: ID;
  /** 완료한 집중 횟수 (긴 휴식 판단) */
  focusCount: number;
  countdownMin: number;
  /** 방금 끝난 단계 알림용 */
  lastFinished: { phase: SessionType; at: number } | null;

  start: (opts?: { mode?: TimerMode; taskId?: ID; subjectId?: ID; minutes?: number }) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  skip: () => void;
  setMode: (m: TimerMode) => void;
  setCountdownMin: (m: number) => void;
  link: (taskId?: ID, subjectId?: ID) => void;
  /** 목표 시각 도달 시 엔진이 호출. 단계 종료 시각을 정확히 기록 */
  complete: () => SessionType | null;
}

export const elapsedMs = (s: Pick<TimerState, 'startedAt' | 'elapsedBefore'>, now = Date.now()) =>
  s.elapsedBefore + (s.startedAt ? now - s.startedAt : 0);

export const remainingMs = (s: TimerState, now = Date.now()) =>
  s.targetMs == null ? null : Math.max(0, s.targetMs - elapsedMs(s, now));

/** 진행 구간을 세션으로 기록 (10초 미만은 버림) */
const record = (s: TimerState, endMs: number) => {
  if (!s.startedAt) return;
  if (endMs - s.startedAt < 10_000) return;
  useData.getState().addSession({
    start: new Date(s.startedAt).toISOString(),
    end: new Date(endMs).toISOString(),
    type: s.phase,
    taskId: s.phase === 'focus' ? s.taskId : undefined,
    subjectId: s.phase === 'focus' ? s.subjectId : undefined,
  });
};

const settings = () => useData.getState().settings;

const targetFor = (mode: TimerMode, phase: SessionType, focusCount: number, countdownMin: number) => {
  const st = settings();
  if (mode === 'stopwatch') return null;
  if (mode === 'countdown') return countdownMin * 60_000;
  if (phase === 'focus') return st.focusMin * 60_000;
  const long = st.longBreakEvery > 0 && focusCount > 0 && focusCount % st.longBreakEvery === 0;
  return (long ? st.longBreakMin : st.breakMin) * 60_000;
};

export const useTimer = create<TimerState>()(
  persist(
    (set, get) => ({
      mode: 'pomodoro',
      phase: 'focus',
      startedAt: null,
      elapsedBefore: 0,
      targetMs: null,
      active: false,
      focusCount: 0,
      countdownMin: 50,
      lastFinished: null,

      start: (opts = {}) => {
        const cur = get();
        if (cur.active) record(cur, Date.now());
        const mode = opts.mode ?? cur.mode;
        const countdownMin = opts.minutes ?? cur.countdownMin;
        let subjectId = opts.subjectId;
        if (opts.taskId && !subjectId) {
          subjectId = useData.getState().tasks.find((t) => t.id === opts.taskId)?.subjectId;
        }
        set({
          mode,
          phase: 'focus',
          startedAt: Date.now(),
          elapsedBefore: 0,
          targetMs: targetFor(mode, 'focus', cur.focusCount, countdownMin),
          active: true,
          taskId: opts.taskId ?? (opts.subjectId ? undefined : cur.taskId),
          subjectId: subjectId ?? (opts.taskId ? undefined : cur.subjectId),
          countdownMin,
          lastFinished: null,
        });
      },
      pause: () => {
        const s = get();
        if (!s.startedAt) return;
        const now = Date.now();
        record(s, now);
        set({ elapsedBefore: elapsedMs(s, now), startedAt: null });
      },
      resume: () => {
        const s = get();
        if (!s.active || s.startedAt) return;
        set({ startedAt: Date.now() });
      },
      stop: () => {
        const s = get();
        record(s, Date.now());
        set({
          active: false, startedAt: null, elapsedBefore: 0, phase: 'focus',
          targetMs: targetFor(s.mode, 'focus', s.focusCount, s.countdownMin),
        });
      },
      skip: () => {
        const s = get();
        if (s.mode !== 'pomodoro') return get().stop();
        record(s, Date.now());
        const nextPhase: SessionType = s.phase === 'focus' ? 'break' : 'focus';
        const focusCount = s.phase === 'focus' ? s.focusCount + 1 : s.focusCount;
        set({
          phase: nextPhase, focusCount, elapsedBefore: 0, startedAt: Date.now(), active: true,
          targetMs: targetFor('pomodoro', nextPhase, focusCount, s.countdownMin),
        });
      },
      setMode: (mode) => {
        const s = get();
        if (s.active) return;
        set({ mode, phase: 'focus', targetMs: targetFor(mode, 'focus', s.focusCount, s.countdownMin) });
      },
      setCountdownMin: (countdownMin) => {
        const s = get();
        set({ countdownMin, targetMs: s.active ? s.targetMs : targetFor(s.mode, 'focus', s.focusCount, countdownMin) });
      },
      link: (taskId, subjectId) => {
        const s = get();
        // 진행 중이면 지금까지를 이전 연결로 기록하고 새 구간 시작
        if (s.startedAt) {
          const now = Date.now();
          record(s, now);
          set({ elapsedBefore: elapsedMs(s, now), startedAt: now });
        }
        if (taskId && !subjectId) subjectId = useData.getState().tasks.find((t) => t.id === taskId)?.subjectId;
        set({ taskId, subjectId });
      },
      complete: () => {
        const s = get();
        if (!s.active || s.targetMs == null || !s.startedAt) return null;
        // 실제 종료 시각 = 구간 시작 + 남은 목표 (엔진 호출 지연과 무관)
        const endAt = s.startedAt + (s.targetMs - s.elapsedBefore);
        record(s, endAt);
        const finished = s.phase;
        if (s.mode === 'pomodoro') {
          const focusCount = finished === 'focus' ? s.focusCount + 1 : s.focusCount;
          const nextPhase: SessionType = finished === 'focus' ? 'break' : 'focus';
          const auto = finished === 'focus' && settings().autoStartBreak;
          set({
            phase: nextPhase, focusCount, elapsedBefore: 0,
            startedAt: auto ? endAt : null, active: auto,
            targetMs: targetFor('pomodoro', nextPhase, focusCount, s.countdownMin),
            lastFinished: { phase: finished, at: endAt },
          });
        } else {
          set({
            active: false, startedAt: null, elapsedBefore: 0,
            targetMs: targetFor(s.mode, 'focus', s.focusCount, s.countdownMin),
            lastFinished: { phase: finished, at: endAt },
          });
        }
        return finished;
      },
    }),
    {
      name: 'study-planner:timer',
      version: 1,
      onRehydrateStorage: () => (state) => {
        if (state && !state.active && state.targetMs == null && state.mode !== 'stopwatch') {
          state.targetMs = targetFor(state.mode, state.phase, state.focusCount, state.countdownMin);
        }
      },
    },
  ),
);

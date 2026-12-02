import { useEffect, useRef, useState } from 'react';
import { isTaskDone, subjectById, tasksOn, useData } from '../store/data';
import { elapsedMs, remainingMs, useTimer, type TimerMode } from '../store/timer';
import { Icon, PageHead, Segmented, SubjectTag } from '../components/ui';
import { useNow } from '../hooks/engine';
import { minutesByDay } from '../lib/stats';
import { clock, durationLabel, todayKey } from '../lib/time';
import { unlockAudio } from '../lib/notify';

export function Timer() {
  const t = useTimer();
  const now = useNow(250);
  const { tasks, subjects, sessions, settings } = useData();
  const today = todayKey();
  const todays = tasksOn(tasks, today).filter((x) => !isTaskDone(x, today));
  const task = tasks.find((x) => x.id === t.taskId);
  const subject = subjectById(subjects, t.subjectId);
  const wrap = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [noise, setNoise] = useState(false);

  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  useEffect(() => (noise ? startNoise() : undefined), [noise]);

  const rem = remainingMs(t, now);
  const el = elapsedMs(t, now);
  const display = t.active ? rem ?? el : t.targetMs ?? 0;
  const progress = t.targetMs ? Math.min(1, el / t.targetMs) : 0;
  const studied = minutesByDay(sessions, [today])[today] + (t.active && t.startedAt && t.phase === 'focus' ? (now - t.startedAt) / 60000 : 0);

  const R = 140;
  const C = 2 * Math.PI * R;

  const begin = () => {
    unlockAudio();
    t.start({ taskId: t.taskId, subjectId: t.subjectId });
  };

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrap.current?.requestFullscreen?.();
  };

  return (
    <div className="page">
      <PageHead title="타이머" sub={`오늘 공부 ${durationLabel(studied)} · 집중 ${t.focusCount}회`} />
      <div ref={wrap} className={`timer-stage ${t.phase} ${full ? 'full' : ''}`}>
        {!full && (
          <Segmented<TimerMode>
            value={t.mode}
            onChange={(m) => t.setMode(m)}
            label="타이머 종류"
            options={[{ value: 'pomodoro', label: '포모도로' }, { value: 'stopwatch', label: '스톱워치' }, { value: 'countdown', label: '카운트다운' }]}
          />
        )}
        <div className="dial">
          <svg viewBox="0 0 320 320" aria-hidden="true">
            <circle cx="160" cy="160" r={R} className="dial-track" />
            {t.targetMs != null && (
              <circle cx="160" cy="160" r={R} className="dial-fill" strokeDasharray={C} strokeDashoffset={C * (1 - progress)} transform="rotate(-90 160 160)" style={{ stroke: t.phase === 'break' ? 'var(--green)' : subject?.color ?? 'var(--primary)' }} />
            )}
          </svg>
          <div className="dial-center">
            <span className="dial-phase">{t.phase === 'break' ? '휴식' : t.mode === 'stopwatch' ? '경과' : '집중'}</span>
            <span className="dial-clock tabular" role="timer" aria-live="off">{clock(display)}</span>
            <span className="dial-task">{task?.title ?? subject?.name ?? '연결 없음'}</span>
          </div>
        </div>

        {t.mode === 'countdown' && !t.active && (
          <div className="chips center">
            {[10, 25, 30, 45, 50, 60, 90].map((m) => (
              <button key={m} className={`chip ${t.countdownMin === m ? 'on' : ''}`} onClick={() => t.setCountdownMin(m)}>{m}분</button>
            ))}
          </div>
        )}
        {t.mode === 'pomodoro' && !t.active && (
          <p className="muted small center">집중 {settings.focusMin}분 · 휴식 {settings.breakMin}분 · {settings.longBreakEvery}회마다 긴 휴식 {settings.longBreakMin}분 <a className="link" href="#/settings">변경</a></p>
        )}

        <div className="timer-controls">
          {!t.active ? (
            <button className="btn-store" onClick={begin}><Icon name="play" size={18} /> 시작</button>
          ) : (
            <>
              {t.startedAt ? (
                <button className="round-lg" onClick={t.pause} aria-label="일시정지"><Icon name="pause" size={26} /></button>
              ) : (
                <button className="round-lg primary" onClick={t.resume} aria-label="계속"><Icon name="play" size={26} /></button>
              )}
              {t.mode === 'pomodoro' && (
                <button className="round-lg ghost" onClick={t.skip} aria-label={t.phase === 'focus' ? '휴식으로 건너뛰기' : '집중으로 건너뛰기'}><Icon name="skip" size={22} /></button>
              )}
              <button className="round-lg ghost" onClick={t.stop} aria-label="종료하고 기록"><Icon name="stop" size={20} /></button>
            </>
          )}
        </div>

        <div className="timer-extras">
          <button className={`chip ${noise ? 'on' : ''}`} onClick={() => setNoise(!noise)}>백색소음 {noise ? '켜짐' : '끔'}</button>
          <button className="chip" onClick={toggleFull}><Icon name="expand" size={14} /> {full ? '집중 모드 종료' : '집중 모드'}</button>
        </div>
      </div>

      {!full && (
        <section className="card">
          <div className="card-head"><h2>무엇을 공부하나요?</h2><span className="muted small">종료 시 이 할 일·과목으로 자동 기록</span></div>
          <ul className="pick-list">
            {todays.map((x) => (
              <li key={x.id}>
                <button className={`pick ${t.taskId === x.id ? 'on' : ''}`} onClick={() => t.link(x.id)}>
                  <span>{x.title}</span>
                  <SubjectTag subject={subjectById(subjects, x.subjectId)} />
                </button>
              </li>
            ))}
            {subjects.map((s) => (
              <li key={s.id}>
                <button className={`pick ${!t.taskId && t.subjectId === s.id ? 'on' : ''}`} onClick={() => t.link(undefined, s.id)}>
                  <span>{s.name} <span className="muted">(과목만)</span></span>
                  <i className="dot" style={{ background: s.color }} />
                </button>
              </li>
            ))}
            <li>
              <button className={`pick ${!t.taskId && !t.subjectId ? 'on' : ''}`} onClick={() => t.link(undefined, undefined)}>연결 없음</button>
            </li>
          </ul>
        </section>
      )}
    </div>
  );
}

/** 브라우저 내장 갈색 소음(외부 음원 없음) */
function startNoise() {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  const ctx = new AC();
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.5;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const gain = ctx.createGain();
  gain.gain.value = 0.35;
  src.connect(gain).connect(ctx.destination);
  src.start();
  return () => {
    src.stop();
    void ctx.close();
  };
}

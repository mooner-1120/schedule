import { useState } from 'react';
import { eventsOn, subjectById, tasksOn, useData } from '../store/data';
import { elapsedMs, remainingMs, useTimer } from '../store/timer';
import { useUi } from '../store/ui';
import { freeSlots, TaskRow } from '../components/TaskRow';
import { Empty, Icon, PageHead, SubjectTag } from '../components/ui';
import { useNow, go } from '../hooks/engine';
import { minutesByDay, minutesByTask } from '../lib/stats';
import { clock, dateKey, daysBetween, ddayLabel, durationLabel, longDate, minToHHMM, shortDate } from '../lib/time';

export function Today() {
  const now = useNow(1000);
  const today = dateKey(new Date(now));
  const { tasks, events, sessions, subjects, settings, addTask, reflections, setReflection } = useData();
  const openTask = useUi((s) => s.openTask);
  const [quick, setQuick] = useState('');
  const [quickSubject, setQuickSubject] = useState(subjects[0]?.id ?? '');

  const list = tasksOn(tasks, today);
  const remaining = list.filter((t) => !t.completions[today]);
  const totalEst = list.reduce((a, t) => a + t.estimateMin, 0);
  const actualByTask = minutesByTask(sessions, today);
  const studied = minutesByDay(sessions, [today])[today] + liveFocus(now);
  const doneCount = list.length - remaining.length;

  const dayEvents = eventsOn(events, today);
  const nowMin = new Date(now).getHours() * 60 + new Date(now).getMinutes();
  const free = freeSlots(dayEvents, Math.max(settings.dayStartHour * 60, nowMin - (nowMin % 15)), settings.dayEndHour * 60);

  // 다가오는 D-day와 마감 (가까운 순 3건)
  const upcoming = [
    ...events.filter((e) => e.kind === 'exam' && !e.weekly && e.date && e.date >= today).map((e) => ({ id: e.id, title: e.title, date: e.date!, type: '시험', subjectId: e.subjectId })),
    ...tasks.filter((t) => t.dueDate && t.dueDate >= today && !t.completions[t.repeat === 'none' ? t.date : today]).map((t) => ({ id: t.id, title: t.title, date: t.dueDate!, type: '마감', subjectId: t.subjectId })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);

  const quickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const title = quick.trim();
    if (!title) return;
    // "영어 단어 30" 처럼 끝에 숫자를 붙이면 예상 시간(분)으로 인식
    const m = title.match(/^(.*?)\s+(\d{1,3})(분)?$/);
    addTask({ title: m ? m[1] : title, estimateMin: m ? Number(m[2]) : 30, subjectId: quickSubject || undefined, date: today, repeat: 'none' });
    setQuick('');
  };

  return (
    <div className="page">
      <PageHead title="오늘" sub={longDate(today)} actions={<button className="btn-primary" onClick={() => openTask(undefined, { date: today })}><Icon name="plus" size={16} /> 할 일</button>} />

      <section className="summary-strip">
        <div><span className="stat-num tabular">{durationLabel(studied)}</span><span className="stat-label">오늘 공부</span></div>
        <div><span className="stat-num tabular">{durationLabel(totalEst)}</span><span className="stat-label">계획한 시간</span></div>
        <div><span className="stat-num tabular">{doneCount}/{list.length}</span><span className="stat-label">완료</span></div>
      </section>

      <div className="dash-grid">
        <section className="card span-2">
          <div className="card-head">
            <h2>오늘 할 일</h2>
            <span className="muted">남은 예상 {durationLabel(remaining.reduce((a, t) => a + t.estimateMin, 0))}</span>
          </div>
          <form className="quick-add" onSubmit={quickAdd}>
            <select value={quickSubject} onChange={(e) => setQuickSubject(e.target.value)} aria-label="과목">
              <option value="">과목 없음</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <input value={quick} onChange={(e) => setQuick(e.target.value)} placeholder="할 일 입력 후 Enter (끝에 숫자 = 예상 분)" aria-label="빠른 할 일 추가" />
            <button className="btn-primary sm" disabled={!quick.trim()}>추가</button>
          </form>
          {list.length ? (
            <ul className="task-list">
              {list.map((t) => <TaskRow key={t.id} task={t} day={today} actualMin={actualByTask[t.id]} />)}
            </ul>
          ) : (
            <Empty title="오늘 할 일을 3~5개 적어 보세요">
              <p>각각 예상 시간을 적으면 저녁에 계획 대비 실제 시간을 비교할 수 있어요.</p>
            </Empty>
          )}
        </section>

        <ActiveTimerCard now={now} />

        <section className="card">
          <div className="card-head"><h2>오늘 시간표</h2><a className="link" href="#/timetable">편집</a></div>
          {dayEvents.length === 0 && free.length === 0 ? (
            <Empty title="오늘 등록된 수업이 없어요" />
          ) : (
            <ol className="agenda">
              {[...dayEvents.map((e) => ({ k: 'e' + e.id, s: e.startMin, node: (
                <li key={'e' + e.id} className={`agenda-item ${e.endMin <= nowMin ? 'past' : ''} ${e.startMin <= nowMin && nowMin < e.endMin ? 'now' : ''}`}>
                  <span className="agenda-time tabular">{minToHHMM(e.startMin)}</span>
                  <span className="agenda-bar" style={{ background: e.color }} />
                  <span className="agenda-title">{e.title}<small>{minToHHMM(e.startMin)}–{minToHHMM(e.endMin)}</small></span>
                </li>) })),
              ...free.map(([a, b]) => ({ k: 'f' + a, s: a, node: (
                <li key={'f' + a} className="agenda-item free">
                  <span className="agenda-time tabular">{minToHHMM(a)}</span>
                  <span className="agenda-bar" />
                  <span className="agenda-title">빈 시간 {durationLabel(b - a)}<small>{minToHHMM(a)}–{minToHHMM(b)}</small></span>
                </li>) }))].sort((x, y) => x.s - y.s).map((x) => x.node)}
            </ol>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h2>D-day · 마감</h2><a className="link" href="#/scheduler/month">전체</a></div>
          {upcoming.length ? (
            <ul className="dday-list">
              {upcoming.map((u) => (
                <li key={u.type + u.id}>
                  <span className={`dday ${daysBetween(today, u.date) <= 3 ? 'urgent' : ''}`}>{ddayLabel(today, u.date)}</span>
                  <span className="dday-title">{u.title}<small>{u.type} · {shortDate(u.date)} <SubjectTag subject={subjectById(subjects, u.subjectId)} /></small></span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="다가오는 시험·마감이 없어요">
              <button className="link" onClick={() => useUi.getState().openEvent(undefined, { kind: 'exam', weekly: false, date: today })}>시험 일정 추가</button>
            </Empty>
          )}
        </section>

        <section className="card span-2">
          <div className="card-head"><h2>오늘 한 줄 회고</h2><a className="link" href="#/stats">하루 요약</a></div>
          <input
            className="reflection-input"
            defaultValue={reflections[today]?.text ?? ''}
            key={today}
            maxLength={120}
            placeholder="오늘 공부는 어땠나요? 한 줄이면 충분해요"
            onBlur={(e) => setReflection(today, e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </section>
      </div>
    </div>
  );
}

/** 오늘 통계에 진행 중 세션을 실시간으로 더한다 */
function liveFocus(now: number) {
  const t = useTimer.getState();
  if (!t.active || !t.startedAt || t.phase !== 'focus') return 0;
  return (now - t.startedAt) / 60000;
}

function ActiveTimerCard({ now }: { now: number }) {
  const t = useTimer();
  const task = useData((s) => s.tasks.find((x) => x.id === t.taskId));
  const subject = useData((s) => s.subjects.find((x) => x.id === t.subjectId));
  const focusMin = useData((s) => s.settings.focusMin);
  if (!t.active) {
    return (
      <section className="card timer-card idle">
        <div className="card-head"><h2>타이머</h2></div>
        <p className="big-clock tabular muted">{clock(focusMin * 60000)}</p>
        <p className="muted small">할 일 옆 시작 버튼을 누르면 공부 시간이 그 과목에 자동으로 기록돼요.</p>
        <button className="btn-secondary" onClick={() => t.start({ mode: 'pomodoro' })}>과목 없이 시작</button>
      </section>
    );
  }
  const rem = remainingMs(t, now);
  return (
    <section className={`card timer-card ${t.phase}`}>
      <div className="card-head"><h2>{t.phase === 'break' ? '휴식 중' : '진행 중'}</h2><button className="link" onClick={() => go('timer')}>크게 보기</button></div>
      <p className="big-clock tabular">{clock(rem ?? elapsedMs(t, now))}</p>
      <p className="timer-task">{task?.title ?? '연결된 할 일 없음'} <SubjectTag subject={subject} /></p>
      <div className="row gap">
        {t.startedAt ? <button className="btn-secondary" onClick={t.pause}>일시정지</button> : <button className="btn-primary" onClick={t.resume}>계속</button>}
        <button className="btn-text" onClick={t.stop}>종료</button>
      </div>
    </section>
  );
}

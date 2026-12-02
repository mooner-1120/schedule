import { useData, sessionMinutes, subjectById } from '../store/data';
import { PageHead, Segmented, Empty, Icon, SubjectTag } from '../components/ui';
import { go } from '../hooks/engine';
import { completionRate, focusSessions, minutesByDay, minutesBySubject, plannedMinutes, sessionDay, streak, subjectColor, subjectName } from '../lib/stats';
import { addDays, durationLabel, minToHHMM, parseKey, shortDate, startOfWeek, todayKey, WEEKDAY_LABEL, weekKeys } from '../lib/time';
import type { DateKey } from '../types';

export function Stats({ params }: { params: string[] }) {
  const view = params[0] === 'day' ? 'day' : 'week';
  const anchor: DateKey = /^\d{4}-\d{2}-\d{2}$/.test(params[1] ?? '') ? params[1] : todayKey();
  const { sessions } = useData();
  const nav = (v: string, d: DateKey) => go(`stats/${v}/${d}`);
  const step = (n: number) => nav(view, addDays(anchor, view === 'day' ? n : n * 7));
  const s0 = parseKey(startOfWeek(anchor));
  const label = view === 'day' ? shortDate(anchor) : `${s0.getMonth() + 1}월 ${s0.getDate()}일 주`;

  return (
    <div className="page">
      <PageHead title="통계·회고" sub={`연속 학습 ${streak(sessions, todayKey())}일`} />
      <div className="toolbar">
        <Segmented value={view} onChange={(v) => nav(v, anchor)} options={[{ value: 'day', label: '일간 요약' }, { value: 'week', label: '주간 리포트' }]} />
        <div className="toolbar-nav">
          <button className="icon-btn" onClick={() => step(-1)} aria-label="이전"><Icon name="chevL" /></button>
          <strong className="toolbar-title">{label}</strong>
          <button className="icon-btn" onClick={() => step(1)} aria-label="다음"><Icon name="chevR" /></button>
        </div>
      </div>
      {view === 'day' ? <DaySummary day={anchor} /> : <WeekReport anchor={anchor} />}
    </div>
  );
}

function SubjectBars({ data, goals }: { data: Record<string, number>; goals?: boolean }) {
  const { subjects } = useData();
  const keys = Array.from(new Set([...Object.keys(data), ...(goals ? subjects.filter((s) => s.weeklyGoalMin > 0).map((s) => s.id) : [])]));
  const total = Object.values(data).reduce((a, b) => a + b, 0);
  if (!keys.length) return <Empty title="기록된 공부 시간이 없어요"><p>타이머로 공부하면 여기에 과목별로 모여요.</p></Empty>;
  keys.sort((a, b) => (data[b] ?? 0) - (data[a] ?? 0));
  return (
    <>
      {total > 0 && (
        <div className="ratio-bar" aria-label="과목별 비율">
          {keys.filter((k) => data[k]).map((k) => <i key={k} style={{ flex: data[k], background: subjectColor(subjects, k) }} title={`${subjectName(subjects, k)} ${Math.round((data[k] / total) * 100)}%`} />)}
        </div>
      )}
      <ul className="subject-bars">
        {keys.map((k) => {
          const goal = goals ? subjects.find((s) => s.id === k)?.weeklyGoalMin ?? 0 : 0;
          const v = data[k] ?? 0;
          const pct = goal ? Math.min(1, v / goal) : total ? v / total : 0;
          return (
            <li key={k}>
              <span className="sb-name"><i style={{ background: subjectColor(subjects, k) }} />{subjectName(subjects, k)}</span>
              <span className="sb-track"><span style={{ width: `${pct * 100}%`, background: subjectColor(subjects, k) }} /></span>
              <span className="sb-val tabular">
                {durationLabel(v)}
                {goal ? <small> / {durationLabel(goal)}</small> : total ? <small> {Math.round((v / total) * 100)}%</small> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function DaySummary({ day }: { day: DateKey }) {
  const { sessions, tasks, subjects, reflections, setReflection, deleteSession } = useData();
  const actual = minutesByDay(sessions, [day])[day];
  const planned = plannedMinutes(tasks, day);
  const rate = completionRate(tasks, day);
  const daySessions = focusSessions(sessions).filter((s) => sessionDay(s) === day).sort((a, b) => a.start.localeCompare(b.start));

  return (
    <div className="stack">
      <section className="summary-strip">
        <div><span className="stat-num tabular">{durationLabel(actual)}</span><span className="stat-label">실제 공부</span></div>
        <div><span className="stat-num tabular">{durationLabel(planned)}</span><span className="stat-label">계획</span></div>
        <div><span className="stat-num tabular">{planned ? `${Math.round((actual / planned) * 100)}%` : '–'}</span><span className="stat-label">계획 대비 실행</span></div>
        <div><span className="stat-num tabular">{rate == null ? '–' : `${Math.round(rate * 100)}%`}</span><span className="stat-label">할 일 완료율</span></div>
      </section>
      <section className="card">
        <div className="card-head"><h2>과목별 비율</h2></div>
        <SubjectBars data={minutesBySubject(sessions, [day])} />
      </section>
      <section className="card">
        <div className="card-head"><h2>한 줄 회고</h2></div>
        <input className="reflection-input" key={day} defaultValue={reflections[day]?.text ?? ''} maxLength={120} placeholder="오늘 잘한 점이나 내일 바꿀 점 한 줄" onBlur={(e) => setReflection(day, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </section>
      <section className="card">
        <div className="card-head"><h2>세션 기록</h2><span className="muted small">{daySessions.length}개</span></div>
        {daySessions.length ? (
          <ul className="session-list">
            {daySessions.map((s) => {
              const st = new Date(s.start);
              const en = new Date(s.end);
              const task = tasks.find((t) => t.id === s.taskId);
              return (
                <li key={s.id}>
                  <span className="tabular">{minToHHMM(st.getHours() * 60 + st.getMinutes())}–{minToHHMM(en.getHours() * 60 + en.getMinutes())}</span>
                  <span className="grow">{task?.title ?? '자유 공부'} <SubjectTag subject={subjectById(subjects, s.subjectId)} /></span>
                  <span className="tabular">{durationLabel(sessionMinutes(s))}</span>
                  <button className="icon-btn" onClick={() => deleteSession(s.id)} aria-label="세션 삭제"><Icon name="trash" size={16} /></button>
                </li>
              );
            })}
          </ul>
        ) : <Empty title="이 날 타이머 기록이 없어요" />}
      </section>
    </div>
  );
}

function WeekReport({ anchor }: { anchor: DateKey }) {
  const { sessions, tasks, reflections } = useData();
  const days = weekKeys(anchor);
  const byDay = minutesByDay(sessions, days);
  const total = Object.values(byDay).reduce((a, b) => a + b, 0);
  const planned = days.reduce((a, d) => a + plannedMinutes(tasks, d), 0);
  const prevDays = days.map((d) => addDays(d, -7));
  const prevTotal = Object.values(minutesByDay(sessions, prevDays)).reduce((a, b) => a + b, 0);
  const max = Math.max(60, ...days.map((d) => Math.max(byDay[d], plannedMinutes(tasks, d))));
  const today = todayKey();
  const rates = days.map((d) => completionRate(tasks, d)).filter((x): x is number => x != null);
  const avgRate = rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null;
  const diff = total - prevTotal;

  return (
    <div className="stack">
      <section className="summary-strip">
        <div><span className="stat-num tabular">{durationLabel(total)}</span><span className="stat-label">이번 주 공부</span></div>
        <div><span className="stat-num tabular">{planned ? `${Math.round((total / planned) * 100)}%` : '–'}</span><span className="stat-label">계획 대비 실행</span></div>
        <div><span className="stat-num tabular">{avgRate == null ? '–' : `${Math.round(avgRate * 100)}%`}</span><span className="stat-label">평균 완료율</span></div>
        <div><span className={`stat-num tabular ${diff >= 0 ? 'up' : 'down'}`}>{diff >= 0 ? '+' : '−'}{durationLabel(Math.abs(diff))}</span><span className="stat-label">지난주 대비</span></div>
      </section>
      <section className="card">
        <div className="card-head"><h2>요일별 공부 시간</h2><span className="legend"><i className="lg-actual" />실제 <i className="lg-plan" />계획</span></div>
        <div className="week-chart" role="img" aria-label="요일별 계획 대비 실제 공부 시간">
          {days.map((d) => {
            const p = plannedMinutes(tasks, d);
            return (
              <button key={d} className={`wc-col ${d === today ? 'today' : ''}`} onClick={() => go(`stats/day/${d}`)}>
                <span className="wc-val tabular">{byDay[d] >= 1 ? durationLabel(byDay[d]) : ''}</span>
                <span className="wc-bars">
                  <span className="wc-plan" style={{ height: `${(p / max) * 100}%` }} />
                  <span className="wc-actual" style={{ height: `${(byDay[d] / max) * 100}%` }} />
                </span>
                <span className="wc-label">{WEEKDAY_LABEL[parseKey(d).getDay()]}</span>
              </button>
            );
          })}
        </div>
      </section>
      <section className="card">
        <div className="card-head"><h2>과목별 주간 목표</h2><a className="link" href="#/settings">목표 수정</a></div>
        <SubjectBars data={minutesBySubject(sessions, days)} goals />
      </section>
      <section className="card">
        <div className="card-head"><h2>이번 주 회고</h2></div>
        {days.some((d) => reflections[d]) ? (
          <ul className="reflection-list">
            {days.filter((d) => reflections[d]).map((d) => <li key={d}><small>{shortDate(d)}</small>{reflections[d].text}</li>)}
          </ul>
        ) : <Empty title="이번 주 남긴 회고가 없어요" />}
        <p className="hint">다음 주 계획은 이 리포트를 보고 과목별 목표 시간을 조정해 보세요.</p>
      </section>
    </div>
  );
}

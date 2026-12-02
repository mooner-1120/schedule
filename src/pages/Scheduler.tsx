import { eventsOn, isTaskDone, tasksOn, useData } from '../store/data';
import { useUi } from '../store/ui';
import { TimeGrid } from '../components/TimeGrid';
import { TaskRow } from '../components/TaskRow';
import { Empty, Icon, PageHead, Segmented } from '../components/ui';
import { go } from '../hooks/engine';
import { minutesByTask } from '../lib/stats';
import { addDays, dateKey, durationLabel, parseKey, shortDate, startOfWeek, todayKey, WEEKDAY_LABEL, weekKeys } from '../lib/time';
import type { DateKey } from '../types';

type View = 'day' | 'week' | 'month';

export function Scheduler({ params }: { params: string[] }) {
  const view: View = (['day', 'week', 'month'] as const).includes(params[0] as View) ? (params[0] as View) : 'week';
  const anchor: DateKey = /^\d{4}-\d{2}-\d{2}$/.test(params[1] ?? '') ? params[1] : todayKey();
  const { openTask, openEvent } = useUi();
  const nav = (v: View, d: DateKey) => go(`scheduler/${v}/${d}`);

  const step = (dir: number) => {
    if (view === 'day') nav(view, addDays(anchor, dir));
    else if (view === 'week') nav(view, addDays(anchor, dir * 7));
    else {
      const d = parseKey(anchor);
      nav(view, dateKey(new Date(d.getFullYear(), d.getMonth() + dir, 1)));
    }
  };

  const a = parseKey(anchor);
  const title =
    view === 'day' ? shortDate(anchor)
    : view === 'week' ? (() => { const s = parseKey(startOfWeek(anchor)); const e = parseKey(addDays(startOfWeek(anchor), 6)); return `${s.getMonth() + 1}월 ${s.getDate()}일 – ${e.getMonth() + 1}월 ${e.getDate()}일`; })()
    : `${a.getFullYear()}년 ${a.getMonth() + 1}월`;

  return (
    <div className="page wide">
      <PageHead
        title="스케줄러"
        actions={
          <>
            <button className="btn-secondary" onClick={() => openEvent(undefined, { kind: 'exam', weekly: false, date: anchor })}><Icon name="flag" size={16} /> 시험·일정</button>
            <button className="btn-primary" onClick={() => openTask(undefined, { date: view === 'day' ? anchor : todayKey() })}><Icon name="plus" size={16} /> 할 일</button>
          </>
        }
      />
      <div className="toolbar">
        <Segmented value={view} onChange={(v) => nav(v, anchor)} label="보기" options={[{ value: 'day', label: '일간' }, { value: 'week', label: '주간' }, { value: 'month', label: '월간' }]} />
        <div className="toolbar-nav">
          <button className="icon-btn" onClick={() => step(-1)} aria-label="이전"><Icon name="chevL" /></button>
          <strong className="toolbar-title">{title}</strong>
          <button className="icon-btn" onClick={() => step(1)} aria-label="다음"><Icon name="chevR" /></button>
          <button className="btn-text" onClick={() => nav(view, todayKey())}>오늘</button>
        </div>
      </div>
      {view === 'day' && <DayView day={anchor} />}
      {view === 'week' && (
        <>
          <p className="hint">할 일을 위쪽 칸에서 시간표의 빈 시간으로 끌어다 놓으면 배정돼요. 빈 칸을 누르면 그 시각에 할 일을 추가합니다.</p>
          <div className="scroll-x"><TimeGrid days={weekKeys(anchor)} onDayClick={(d) => nav('day', d)} /></div>
        </>
      )}
      {view === 'month' && <MonthView anchor={anchor} onPick={(d) => nav('day', d)} />}
    </div>
  );
}

function DayView({ day }: { day: DateKey }) {
  const { tasks, sessions } = useData();
  const list = tasksOn(tasks, day);
  const actual = minutesByTask(sessions, day);
  return (
    <div className="day-view">
      <section className="card">
        <div className="card-head">
          <h2>할 일</h2>
          <span className="muted">예상 {durationLabel(list.reduce((a, t) => a + t.estimateMin, 0))}</span>
        </div>
        {list.length ? (
          <ul className="task-list">{list.map((t) => <TaskRow key={t.id} task={t} day={day} actualMin={actual[t.id]} draggable />)}</ul>
        ) : (
          <Empty title="이 날 할 일이 없어요" />
        )}
      </section>
      <div className="scroll-x"><TimeGrid days={[day]} /></div>
    </div>
  );
}

function MonthView({ anchor, onPick }: { anchor: DateKey; onPick: (d: DateKey) => void }) {
  const { tasks, events, subjects } = useData();
  const a = parseKey(anchor);
  const first = dateKey(new Date(a.getFullYear(), a.getMonth(), 1));
  const gridStart = startOfWeek(first);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const today = todayKey();
  const color = (id?: string) => subjects.find((s) => s.id === id)?.color ?? 'var(--primary)';

  return (
    <div className="month">
      {[1, 2, 3, 4, 5, 6, 0].map((d) => <div key={d} className="month-wd">{WEEKDAY_LABEL[d]}</div>)}
      {cells.map((d) => {
        const date = parseKey(d);
        const inMonth = date.getMonth() === a.getMonth();
        const exams = eventsOn(events, d).filter((e) => !e.weekly);
        const ts = tasksOn(tasks, d);
        const dues = tasks.filter((t) => t.dueDate === d);
        const done = ts.filter((t) => isTaskDone(t, d)).length;
        return (
          <button key={d} className={`month-cell ${inMonth ? '' : 'out'} ${d === today ? 'today' : ''}`} onClick={() => onPick(d)}>
            <span className="month-num">{date.getDate()}</span>
            {exams.slice(0, 2).map((e) => <span key={e.id} className={`month-pill ${e.kind === 'exam' ? 'exam' : ''}`} style={{ ['--c' as string]: e.color }}>{e.title}</span>)}
            {dues.slice(0, 1).map((t) => <span key={t.id} className="month-pill due">마감 · {t.title}</span>)}
            {ts.length > 0 && (
              <span className="month-dots" aria-label={`할 일 ${ts.length}개 중 ${done}개 완료`}>
                {ts.slice(0, 5).map((t) => <i key={t.id} style={{ background: color(t.subjectId), opacity: isTaskDone(t, d) ? 0.35 : 1 }} />)}
                {ts.length > 5 && <small>+{ts.length - 5}</small>}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

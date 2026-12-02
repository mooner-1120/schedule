import { useState } from 'react';
import { eventsOn, isTaskDone, tasksOn, useData } from '../store/data';
import { useUi } from '../store/ui';
import type { DateKey } from '../types';
import { minToHHMM, parseKey, todayKey, WEEKDAY_LABEL } from '../lib/time';
import { useNow } from '../hooks/engine';

const HOUR_PX = 52;
const SNAP = 15;

/**
 * 일간·주간 캘린더 그리드.
 * 시간표·일정 블록은 "이미 찬 시간"으로 보이고, 할 일은 드래그해 빈 시간에 배정한다.
 */
export function TimeGrid({ days, onDayClick }: { days: DateKey[]; onDayClick?: (d: DateKey) => void }) {
  const { tasks, events, subjects, settings, updateTask } = useData();
  const { openTask, openEvent } = useUi();
  const now = useNow(60_000);
  const today = todayKey();
  const [hover, setHover] = useState<{ day: DateKey; min: number } | null>(null);
  const startMin = settings.dayStartHour * 60;
  const endMin = settings.dayEndHour * 60;
  const hours = Array.from({ length: settings.dayEndHour - settings.dayStartHour }, (_, i) => settings.dayStartHour + i);
  const color = (id?: string) => subjects.find((s) => s.id === id)?.color ?? 'var(--primary)';

  const minFromY = (el: HTMLElement, clientY: number) => {
    const y = clientY - el.getBoundingClientRect().top;
    const m = startMin + Math.round(((y / HOUR_PX) * 60) / SNAP) * SNAP;
    return Math.max(startMin, Math.min(endMin - SNAP, m));
  };

  const dropTask = (taskId: string, day: DateKey, min?: number) => {
    const t = tasks.find((x) => x.id === taskId);
    if (!t) return;
    // 반복 할 일은 시리즈 날짜를 바꾸지 않고 시각만 바꾼다
    updateTask(taskId, t.repeat === 'none' ? { date: day, startMin: min } : { startMin: min });
  };

  const nowMin = new Date(now).getHours() * 60 + new Date(now).getMinutes();

  return (
    <div className="timegrid" style={{ ['--cols' as string]: days.length }}>
      <div className="tg-head">
        <div className="tg-gutter" />
        {days.map((d) => {
          const date = parseKey(d);
          const unscheduled = tasksOn(tasks, d).filter((t) => t.startMin == null);
          return (
            <div
              key={d}
              className={`tg-dayhead ${d === today ? 'today' : ''}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('text/task');
                if (id) dropTask(id, d, undefined);
              }}
            >
              <button className="tg-date" onClick={() => onDayClick?.(d)}>
                <span>{WEEKDAY_LABEL[date.getDay()]}</span>
                <strong>{date.getDate()}</strong>
              </button>
              <div className="tg-tray" aria-label="시간 미배정 할 일">
                {unscheduled.map((t) => (
                  <button
                    key={t.id}
                    className={`tray-chip ${isTaskDone(t, d) ? 'done' : ''}`}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/task', t.id)}
                    onClick={() => openTask(t.id)}
                    style={{ ['--c' as string]: color(t.subjectId) }}
                    title="드래그해서 시간에 배정"
                  >
                    {t.title}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="tg-body">
        <div className="tg-gutter">
          {hours.map((h) => <div key={h} className="tg-hour" style={{ height: HOUR_PX }}>{h < 24 ? `${h}시` : ''}</div>)}
        </div>
        {days.map((d) => {
          const evs = eventsOn(events, d);
          const ts = tasksOn(tasks, d).filter((t) => t.startMin != null);
          return (
            <div
              key={d}
              className={`tg-col ${d === today ? 'today' : ''}`}
              style={{ height: hours.length * HOUR_PX }}
              onDragOver={(e) => {
                e.preventDefault();
                setHover({ day: d, min: minFromY(e.currentTarget, e.clientY) });
              }}
              onDragLeave={() => setHover(null)}
              onDrop={(e) => {
                e.preventDefault();
                setHover(null);
                const id = e.dataTransfer.getData('text/task');
                if (id) dropTask(id, d, minFromY(e.currentTarget, e.clientY));
              }}
              onClick={(e) => {
                if (e.target !== e.currentTarget) return;
                openTask(undefined, { date: d, startMin: minFromY(e.currentTarget, e.clientY) });
              }}
            >
              {hours.map((h) => <div key={h} className="tg-line" style={{ top: (h - settings.dayStartHour) * HOUR_PX }} />)}
              {evs.map((ev) => (
                <button
                  key={ev.id}
                  className={`tg-event kind-${ev.kind}`}
                  style={{ top: ((ev.startMin - startMin) / 60) * HOUR_PX, height: Math.max(18, ((ev.endMin - ev.startMin) / 60) * HOUR_PX - 2), ['--c' as string]: ev.color }}
                  onClick={() => openEvent(ev.id)}
                >
                  <strong>{ev.title}</strong>
                  <span>{minToHHMM(ev.startMin)}–{minToHHMM(ev.endMin)}</span>
                </button>
              ))}
              {ts.map((t) => (
                <button
                  key={t.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/task', t.id)}
                  className={`tg-task ${isTaskDone(t, d) ? 'done' : ''}`}
                  style={{ top: ((t.startMin! - startMin) / 60) * HOUR_PX, height: Math.max(20, (t.estimateMin / 60) * HOUR_PX - 2), ['--c' as string]: color(t.subjectId) }}
                  onClick={() => openTask(t.id)}
                >
                  <strong>{t.title}</strong>
                  <span>{minToHHMM(t.startMin!)} · {t.estimateMin}분</span>
                </button>
              ))}
              {hover?.day === d && (
                <div className="tg-ghost" style={{ top: ((hover.min - startMin) / 60) * HOUR_PX }}>{minToHHMM(hover.min)}</div>
              )}
              {d === today && nowMin >= startMin && nowMin < endMin && (
                <div className="tg-now" style={{ top: ((nowMin - startMin) / 60) * HOUR_PX }} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

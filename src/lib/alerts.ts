import type { DataState } from '../store/data';
import { eventOccursOn, isTaskDone, taskOccursOn } from '../store/data';
import type { DateKey } from '../types';
import { addDays, dateKey, hhmmToMin, keyMinToMs, minToHHMM, weekday } from './time';

/**
 * 알림은 독립 기능이 아니라 일정·할 일·반복 설정이 만들어 내는 결과다.
 * 이 함수가 기간 안에 울려야 할 알림을 모두 계산하고,
 * 알림 엔진과 알림 목록 화면이 같은 결과를 쓴다.
 */
export interface Alert {
  key: string;
  at: number;
  title: string;
  body: string;
  source: 'reminder' | 'class';
  reminderId?: string;
}

type Src = Pick<DataState, 'tasks' | 'events' | 'reminders' | 'settings'>;

const DUE_DEFAULT_MIN = 9 * 60; // 시간 미정 마감은 그날 09:00 기준

export function alertsBetween(st: Src, fromMs: number, toMs: number): Alert[] {
  const out: Alert[] = [];
  // 오프셋이 하루를 넘을 수 있어 앞뒤로 넉넉히 날짜를 훑는다
  let day: DateKey = addDays(dateKey(new Date(fromMs)), -1);
  const last: DateKey = addDays(dateKey(new Date(toMs)), 8);
  const push = (a: Alert) => {
    if (a.at > fromMs && a.at <= toMs) out.push(a);
  };

  while (day <= last) {
    for (const r of st.reminders) {
      if (!r.enabled) continue;
      if (r.target.type === 'none') {
        if (!r.time) continue;
        const ok = r.days && r.days.length ? r.days.includes(weekday(day)) : r.date === day;
        if (ok)
          push({ key: `r:${r.id}:${day}`, at: keyMinToMs(day, hhmmToMin(r.time)), title: r.title || '알림', body: r.time, source: 'reminder', reminderId: r.id });
      } else if (r.target.type === 'event') {
        const ev = st.events.find((e) => e.id === (r.target as { id: string }).id);
        if (ev && eventOccursOn(ev, day))
          push({
            key: `r:${r.id}:${day}`, at: keyMinToMs(day, ev.startMin - r.offsetMin),
            title: r.title || ev.title, body: `${minToHHMM(ev.startMin)} 시작${r.offsetMin ? ` · ${r.offsetMin}분 전` : ''}`,
            source: 'reminder', reminderId: r.id,
          });
      } else {
        const t = st.tasks.find((x) => x.id === (r.target as { id: string }).id);
        if (!t) continue;
        if (t.startMin != null && taskOccursOn(t, day) && !isTaskDone(t, day)) {
          push({
            key: `r:${r.id}:${day}`, at: keyMinToMs(day, t.startMin - r.offsetMin),
            title: r.title || t.title, body: `${minToHHMM(t.startMin)} 시작 예정`, source: 'reminder', reminderId: r.id,
          });
        } else if (t.startMin == null && t.dueDate === day && !isTaskDone(t, t.repeat === 'none' ? t.date : day)) {
          push({
            key: `r:${r.id}:${day}`, at: keyMinToMs(day, DUE_DEFAULT_MIN - r.offsetMin),
            title: r.title || t.title, body: '오늘 마감', source: 'reminder', reminderId: r.id,
          });
        }
      }
    }
    if (st.settings.classReminderMin > 0) {
      for (const ev of st.events) {
        if ((ev.kind === 'class' || ev.kind === 'fixed') && eventOccursOn(ev, day)) {
          push({
            key: `c:${ev.id}:${day}`, at: keyMinToMs(day, ev.startMin - st.settings.classReminderMin),
            title: `${ev.title} ${st.settings.classReminderMin}분 전`,
            body: `${minToHHMM(ev.startMin)}–${minToHHMM(ev.endMin)}`, source: 'class',
          });
        }
      }
    }
    day = addDays(day, 1);
  }
  return out.sort((a, b) => a.at - b.at);
}

import type { DateKey, Session, Subject, Task } from '../types';
import { sessionMinutes, tasksOn } from '../store/data';
import { addDays, dateKey } from './time';

/** 공부 시간 통계는 타이머 세션(집중)에서만 계산한다. 세션은 시작한 날에 귀속 */
export const focusSessions = (sessions: Session[]) => sessions.filter((s) => s.type === 'focus');

export const sessionDay = (s: Session): DateKey => dateKey(new Date(s.start));

export function minutesByDay(sessions: Session[], days: DateKey[]) {
  const set = new Set(days);
  const map: Record<DateKey, number> = Object.fromEntries(days.map((d) => [d, 0]));
  for (const s of focusSessions(sessions)) {
    const d = sessionDay(s);
    if (set.has(d)) map[d] += sessionMinutes(s);
  }
  return map;
}

export function minutesBySubject(sessions: Session[], days: DateKey[]) {
  const set = new Set(days);
  const map: Record<string, number> = {};
  for (const s of focusSessions(sessions)) {
    if (!set.has(sessionDay(s))) continue;
    const k = s.subjectId ?? '__none';
    map[k] = (map[k] ?? 0) + sessionMinutes(s);
  }
  return map;
}

export function minutesByTask(sessions: Session[], day: DateKey) {
  const map: Record<string, number> = {};
  for (const s of focusSessions(sessions)) {
    if (!s.taskId || sessionDay(s) !== day) continue;
    map[s.taskId] = (map[s.taskId] ?? 0) + sessionMinutes(s);
  }
  return map;
}

export function plannedMinutes(tasks: Task[], day: DateKey) {
  return tasksOn(tasks, day).reduce((a, t) => a + t.estimateMin, 0);
}

export function completionRate(tasks: Task[], day: DateKey) {
  const list = tasksOn(tasks, day);
  if (!list.length) return null;
  return list.filter((t) => t.completions[day]).length / list.length;
}

/** 오늘(또는 어제)부터 거꾸로 이어지는 공부한 날 수 */
export function streak(sessions: Session[], today: DateKey) {
  const days = new Set(focusSessions(sessions).filter((s) => sessionMinutes(s) >= 1).map(sessionDay));
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export const subjectName = (subjects: Subject[], id: string) =>
  id === '__none' ? '과목 없음' : subjects.find((s) => s.id === id)?.name ?? '삭제된 과목';

export const subjectColor = (subjects: Subject[], id: string) =>
  id === '__none' ? '#c7c7cc' : subjects.find((s) => s.id === id)?.color ?? '#c7c7cc';

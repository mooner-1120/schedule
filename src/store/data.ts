import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  DateKey, ID, PlannerEvent, Reflection, Reminder, Session, Settings, Subject, Task,
} from '../types';
import { nowIso, uid, weekday } from '../lib/time';

export const SUBJECT_COLORS = [
  '#0066cc', '#ff9f0a', '#30a46c', '#e5484d', '#8e4ec6', '#12a594', '#d6409f', '#7a7a7a',
];

export const DEFAULT_SETTINGS: Settings = {
  focusMin: 25,
  breakMin: 5,
  longBreakMin: 15,
  longBreakEvery: 4,
  autoStartBreak: true,
  classReminderMin: 5,
  sound: true,
  vibrate: true,
  theme: 'system',
  dayStartHour: 7,
  dayEndHour: 24,
};

export interface DataState {
  subjects: Subject[];
  tasks: Task[];
  events: PlannerEvent[];
  sessions: Session[];
  reminders: Reminder[];
  reflections: Record<DateKey, Reflection>;
  settings: Settings;
  settingsUpdatedAt: string;
  /** 이미 울린 알림 키 → 울린 시각(ms) */
  fired: Record<string, number>;

  addSubject: (s: Omit<Subject, 'id'>) => ID;
  updateSubject: (id: ID, patch: Partial<Subject>) => void;
  deleteSubject: (id: ID) => void;

  addTask: (t: Omit<Task, 'id' | 'completions' | 'createdAt' | 'updatedAt'>) => ID;
  updateTask: (id: ID, patch: Partial<Task>) => void;
  deleteTask: (id: ID) => void;
  toggleTask: (id: ID, day: DateKey) => void;

  addEvent: (e: Omit<PlannerEvent, 'id' | 'updatedAt'>) => ID;
  updateEvent: (id: ID, patch: Partial<PlannerEvent>) => void;
  deleteEvent: (id: ID) => void;

  addSession: (s: Omit<Session, 'id'>) => void;
  deleteSession: (id: ID) => void;

  addReminder: (r: Omit<Reminder, 'id' | 'updatedAt'>) => ID;
  updateReminder: (id: ID, patch: Partial<Reminder>) => void;
  deleteReminder: (id: ID) => void;

  setReflection: (date: DateKey, text: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  markFired: (keys: string[]) => void;

  importAll: (data: ExportData) => void;
  resetAll: () => void;
}

export interface ExportData {
  version: 1;
  exportedAt: string;
  subjects: Subject[];
  tasks: Task[];
  events: PlannerEvent[];
  sessions: Session[];
  reminders: Reminder[];
  reflections: Record<DateKey, Reflection>;
  settings: Settings;
}

// 기본 과목은 고정 id를 써서 여러 기기에서 동기화할 때 중복되지 않게 한다
const SEED_AT = '2026-01-01T00:00:00.000Z';
const seedSubjects = (): Subject[] => [
  { id: 'seed-korean', name: '국어', color: SUBJECT_COLORS[3], weeklyGoalMin: 300, updatedAt: SEED_AT },
  { id: 'seed-math', name: '수학', color: SUBJECT_COLORS[0], weeklyGoalMin: 480, updatedAt: SEED_AT },
  { id: 'seed-english', name: '영어', color: SUBJECT_COLORS[2], weeklyGoalMin: 300, updatedAt: SEED_AT },
];

const initial = () => ({
  subjects: seedSubjects(),
  tasks: [] as Task[],
  events: [] as PlannerEvent[],
  sessions: [] as Session[],
  reminders: [] as Reminder[],
  reflections: {} as Record<DateKey, Reflection>,
  settings: DEFAULT_SETTINGS,
  settingsUpdatedAt: SEED_AT,
  fired: {} as Record<string, number>,
});

export const useData = create<DataState>()(
  persist(
    (set) => ({
      ...initial(),

      addSubject: (s) => {
        const id = uid();
        set((st) => ({ subjects: [...st.subjects, { ...s, id, updatedAt: nowIso() }] }));
        return id;
      },
      updateSubject: (id, patch) =>
        set((st) => ({ subjects: st.subjects.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: nowIso() } : s)) })),
      deleteSubject: (id) =>
        set((st) => ({
          subjects: st.subjects.filter((s) => s.id !== id),
          // 기록은 남기고 과목 연결만 끊는다
          tasks: st.tasks.map((t) => (t.subjectId === id ? { ...t, subjectId: undefined, updatedAt: nowIso() } : t)),
          events: st.events.map((e) => (e.subjectId === id ? { ...e, subjectId: undefined, updatedAt: nowIso() } : e)),
          sessions: st.sessions.map((s) => (s.subjectId === id ? { ...s, subjectId: undefined } : s)),
        })),

      addTask: (t) => {
        const id = uid();
        const now = nowIso();
        set((st) => ({ tasks: [...st.tasks, { ...t, id, completions: {}, createdAt: now, updatedAt: now }] }));
        return id;
      },
      updateTask: (id, patch) =>
        set((st) => ({
          tasks: st.tasks.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: nowIso() } : t)),
        })),
      deleteTask: (id) =>
        set((st) => ({
          tasks: st.tasks.filter((t) => t.id !== id),
          reminders: st.reminders.filter((r) => !(r.target.type === 'task' && r.target.id === id)),
        })),
      toggleTask: (id, day) =>
        set((st) => ({
          tasks: st.tasks.map((t) => {
            if (t.id !== id) return t;
            const completions = { ...t.completions };
            if (completions[day]) delete completions[day];
            else completions[day] = true;
            return { ...t, completions, updatedAt: nowIso() };
          }),
        })),

      addEvent: (e) => {
        const id = uid();
        set((st) => ({ events: [...st.events, { ...e, id, updatedAt: nowIso() }] }));
        return id;
      },
      updateEvent: (id, patch) =>
        set((st) => ({
          events: st.events.map((e) => (e.id === id ? { ...e, ...patch, updatedAt: nowIso() } : e)),
        })),
      deleteEvent: (id) =>
        set((st) => ({
          events: st.events.filter((e) => e.id !== id),
          reminders: st.reminders.filter((r) => !(r.target.type === 'event' && r.target.id === id)),
        })),

      addSession: (s) => set((st) => ({ sessions: [...st.sessions, { ...s, id: uid() }] })),
      deleteSession: (id) => set((st) => ({ sessions: st.sessions.filter((s) => s.id !== id) })),

      addReminder: (r) => {
        const id = uid();
        set((st) => ({ reminders: [...st.reminders, { ...r, id, updatedAt: nowIso() }] }));
        return id;
      },
      updateReminder: (id, patch) =>
        set((st) => ({
          reminders: st.reminders.map((r) => (r.id === id ? { ...r, ...patch, updatedAt: nowIso() } : r)),
        })),
      deleteReminder: (id) => set((st) => ({ reminders: st.reminders.filter((r) => r.id !== id) })),

      setReflection: (date, text) =>
        set((st) => {
          const reflections = { ...st.reflections };
          if (text.trim()) reflections[date] = { date, text, updatedAt: nowIso() };
          else delete reflections[date];
          return { reflections };
        }),
      updateSettings: (patch) => set((st) => ({ settings: { ...st.settings, ...patch }, settingsUpdatedAt: nowIso() })),
      markFired: (keys) =>
        set((st) => {
          const now = Date.now();
          const fired: Record<string, number> = {};
          // 3일 지난 키는 정리
          for (const [k, v] of Object.entries(st.fired)) if (now - v < 3 * 86400000) fired[k] = v;
          for (const k of keys) fired[k] = now;
          return { fired };
        }),

      importAll: (d) =>
        set({
          subjects: d.subjects ?? [],
          tasks: d.tasks ?? [],
          events: d.events ?? [],
          sessions: d.sessions ?? [],
          reminders: d.reminders ?? [],
          reflections: d.reflections ?? {},
          settings: { ...DEFAULT_SETTINGS, ...d.settings },
          settingsUpdatedAt: nowIso(),
          fired: {},
        }),
      resetAll: () => set(initial()),
    }),
    { name: 'study-planner:data', version: 1 },
  ),
);

/* ---------- 파생 계산 (순수 함수) ---------- */

export const taskOccursOn = (t: Task, day: DateKey): boolean => {
  if (t.repeat === 'none') return t.date === day;
  if (day < t.date) return false;
  const wd = weekday(day);
  if (t.repeat === 'daily') return true;
  if (t.repeat === 'weekdays') return wd >= 1 && wd <= 5;
  return wd === weekday(t.date);
};

export const isTaskDone = (t: Task, day: DateKey) => !!t.completions[day];

export const tasksOn = (tasks: Task[], day: DateKey) =>
  tasks
    .filter((t) => taskOccursOn(t, day))
    .sort((a, b) => (a.startMin ?? 9999) - (b.startMin ?? 9999) || a.createdAt.localeCompare(b.createdAt));

export const eventOccursOn = (e: PlannerEvent, day: DateKey) =>
  e.weekly ? e.weekday === weekday(day) : e.date === day;

export const eventsOn = (events: PlannerEvent[], day: DateKey) =>
  events.filter((e) => eventOccursOn(e, day)).sort((a, b) => a.startMin - b.startMin);

export const sessionMinutes = (s: Session) =>
  Math.max(0, (new Date(s.end).getTime() - new Date(s.start).getTime()) / 60000);

export const exportData = (st: DataState): ExportData => ({
  version: 1,
  exportedAt: nowIso(),
  subjects: st.subjects,
  tasks: st.tasks,
  events: st.events,
  sessions: st.sessions,
  reminders: st.reminders,
  reflections: st.reflections,
  settings: st.settings,
});

export const subjectById = (subjects: Subject[], id?: ID) =>
  id ? subjects.find((s) => s.id === id) : undefined;

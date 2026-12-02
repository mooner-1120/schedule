// 기획서 5장 데이터 모델: Subject, Task, Event, Session, Reminder, Reflection (+ User 설정)

export type ID = string;
/** 로컬 날짜 키 YYYY-MM-DD (사용자 시간대 기준 하루) */
export type DateKey = string;

export interface Subject {
  id: ID;
  name: string;
  color: string;
  /** 주간 목표 시간(분) */
  weeklyGoalMin: number;
  updatedAt?: string;
}

export type TaskRepeat = 'none' | 'daily' | 'weekdays' | 'weekly';

export interface Task {
  id: ID;
  title: string;
  subjectId?: ID;
  /** 예상 시간(분) */
  estimateMin: number;
  /** 계획한 날(반복이면 시작일) */
  date: DateKey;
  /** 하루 중 배정한 시작 시각(자정부터 분). 없으면 미배정 */
  startMin?: number;
  dueDate?: DateKey;
  repeat: TaskRepeat;
  /** 완료한 날짜 집합 (반복 할 일은 날짜별로 완료) */
  completions: Record<DateKey, true>;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type EventKind = 'class' | 'fixed' | 'event' | 'exam';

/** 일정·시간표 블록. 시간표(주간 반복)와 캘린더가 공유한다 */
export interface PlannerEvent {
  id: ID;
  title: string;
  kind: EventKind;
  subjectId?: ID;
  color: string;
  /** true면 매주 weekday에 반복(시간표 블록) */
  weekly: boolean;
  /** 0=일 ~ 6=토 */
  weekday?: number;
  date?: DateKey;
  startMin: number;
  endMin: number;
  updatedAt: string;
}

export type SessionType = 'focus' | 'break';

/** 모든 공부 시간은 타이머 세션 하나로 기록된다. 시각은 UTC ISO */
export interface Session {
  id: ID;
  start: string;
  end: string;
  type: SessionType;
  taskId?: ID;
  subjectId?: ID;
}

export type ReminderTarget =
  | { type: 'none' }
  | { type: 'task'; id: ID }
  | { type: 'event'; id: ID };

export interface Reminder {
  id: ID;
  title: string;
  enabled: boolean;
  target: ReminderTarget;
  /** 대상 시작 몇 분 전 (대상이 있을 때) */
  offsetMin: number;
  /** 단독 알림 시각 HH:MM */
  time?: string;
  /** 단독 반복 요일. 비어 있으면 date 하루만 */
  days?: number[];
  date?: DateKey;
  /** 이메일로도 받기 (로그인 시 서버가 발송) */
  email?: boolean;
  updatedAt: string;
}

export interface Reflection {
  date: DateKey;
  text: string;
  updatedAt: string;
}

export type ThemePref = 'system' | 'light' | 'dark';

export interface Settings {
  focusMin: number;
  breakMin: number;
  longBreakMin: number;
  longBreakEvery: number;
  autoStartBreak: boolean;
  /** 수업·고정 일정 시작 N분 전 자동 알림 (0이면 끔) */
  classReminderMin: number;
  sound: boolean;
  vibrate: boolean;
  theme: ThemePref;
  dayStartHour: number;
  dayEndHour: number;
}

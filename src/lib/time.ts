import type { DateKey } from '../types';

export const pad = (n: number) => String(n).padStart(2, '0');

export const dateKey = (d: Date): DateKey =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parseKey = (k: DateKey): Date => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const todayKey = () => dateKey(new Date());

export const addDays = (k: DateKey, n: number): DateKey => {
  const d = parseKey(k);
  d.setDate(d.getDate() + n);
  return dateKey(d);
};

export const weekday = (k: DateKey) => parseKey(k).getDay();

/** 월요일 시작 주 */
export const startOfWeek = (k: DateKey): DateKey => {
  const wd = weekday(k);
  return addDays(k, wd === 0 ? -6 : 1 - wd);
};

export const weekKeys = (k: DateKey): DateKey[] => {
  const s = startOfWeek(k);
  return Array.from({ length: 7 }, (_, i) => addDays(s, i));
};

export const daysBetween = (a: DateKey, b: DateKey) =>
  Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86400000);

/** 해당 날짜 자정 + 분 → epoch ms (DST 안전하게 Date 생성자로 계산) */
export const keyMinToMs = (k: DateKey, min: number) => {
  const d = parseKey(k);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, min).getTime();
};

export const WEEKDAY_LABEL = ['일', '월', '화', '수', '목', '금', '토'];

export const minToHHMM = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

export const hhmmToMin = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + (m || 0);
};

/** 타이머 표시용 mm:ss / h:mm:ss */
export const clock = (ms: number) => {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};

/** "1시간 20분" */
export const durationLabel = (min: number) => {
  const m = Math.round(min);
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}시간 ${r}분` : `${h}시간`;
};

export const shortDate = (k: DateKey) => {
  const d = parseKey(k);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAY_LABEL[d.getDay()]})`;
};

export const longDate = (k: DateKey) => {
  const d = parseKey(k);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAY_LABEL[d.getDay()]}요일`;
};

export const ddayLabel = (from: DateKey, to: DateKey) => {
  const n = daysBetween(from, to);
  if (n === 0) return 'D-DAY';
  return n > 0 ? `D-${n}` : `D+${-n}`;
};

export const nowIso = () => new Date().toISOString();

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

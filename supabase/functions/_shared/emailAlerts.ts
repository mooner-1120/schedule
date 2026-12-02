/**
 * 이메일로 보낼 할 일 알림 계산 (서버 Edge Function과 테스트가 함께 쓰는 순수 함수).
 * 앱의 src/lib/alerts.ts 의 할 일 알림 규칙과 같다:
 *  - 시작 시각이 있는 할 일: 그 날 시작 시각 - offsetMin
 *  - 시작 시각이 없고 마감일이 있는 할 일: 마감일 09:00 - offsetMin
 * 서버는 사용자 시간대(timezone)로 날짜와 시각을 해석한다.
 */

export interface TaskLike {
  id: string;
  title: string;
  date: string;
  startMin?: number;
  dueDate?: string;
  repeat: 'none' | 'daily' | 'weekdays' | 'weekly';
  completions?: Record<string, true>;
}

export interface ReminderLike {
  id: string;
  title?: string;
  enabled: boolean;
  email?: boolean;
  target: { type: 'none' } | { type: 'task'; id: string } | { type: 'event'; id: string };
  offsetMin: number;
}

export interface EmailAlert {
  key: string;
  at: number;
  taskId: string;
  title: string;
  /** 예: "14:00 시작 · 10분 전", "오늘 마감" */
  when: string;
  day: string;
}

const DUE_DEFAULT_MIN = 9 * 60;
const pad = (n: number) => String(n).padStart(2, '0');

export const keyParts = (k: string) => k.split('-').map(Number) as [number, number, number];

export const addDaysKey = (k: string, n: number) => {
  const [y, m, d] = keyParts(k);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};

export const weekdayOfKey = (k: string) => {
  const [y, m, d] = keyParts(k);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

const fmtCache = new Map<string, Intl.DateTimeFormat>();
const fmt = (tz: string) => {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    fmtCache.set(tz, f);
  }
  return f;
};

const zonedParts = (ms: number, tz: string) => {
  const p: Record<string, number> = {};
  for (const x of fmt(tz).formatToParts(new Date(ms))) if (x.type !== 'literal') p[x.type] = Number(x.value);
  return p;
};

/** 해당 시각에서 tz의 UTC 오프셋(ms) */
export const tzOffset = (ms: number, tz: string) => {
  const p = zonedParts(ms, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
};

/** tz 기준 날짜 키 */
export const dayKeyInTz = (ms: number, tz: string) => {
  const p = zonedParts(ms, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
};

/** tz 기준 "그 날 자정 + min분" → epoch ms (일광절약시간 안전) */
export const zonedMs = (k: string, min: number, tz: string) => {
  const [y, m, d] = keyParts(k);
  const guess = Date.UTC(y, m - 1, d, 0, min);
  const first = guess - tzOffset(guess, tz);
  return guess - tzOffset(first, tz);
};

export const taskOccursOn = (t: TaskLike, day: string) => {
  if (t.repeat === 'none') return t.date === day;
  if (day < t.date) return false;
  const wd = weekdayOfKey(day);
  if (t.repeat === 'daily') return true;
  if (t.repeat === 'weekdays') return wd >= 1 && wd <= 5;
  return wd === weekdayOfKey(t.date);
};

const hhmm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const offsetLabel = (m: number) => (m === 0 ? '정시' : m % 1440 === 0 ? `${m / 1440}일 전` : m % 60 === 0 ? `${m / 60}시간 전` : `${m}분 전`);

/** (fromMs, toMs] 구간에 울려야 할 이메일 알림 */
export function emailAlertsBetween(
  tasks: TaskLike[], reminders: ReminderLike[], fromMs: number, toMs: number, tz: string,
): EmailAlert[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out: EmailAlert[] = [];
  // 오프셋은 최대 하루 남짓이라 앞뒤 이틀을 훑는다
  const last = addDaysKey(dayKeyInTz(toMs, tz), 2);
  for (let day = addDaysKey(dayKeyInTz(fromMs, tz), -1); day <= last; day = addDaysKey(day, 1)) {
    for (const r of reminders) {
      if (!r.enabled || !r.email || r.target.type !== 'task') continue;
      const t = byId.get(r.target.id);
      if (!t) continue;
      const done = (k: string) => !!t.completions?.[k];
      let at: number | null = null;
      let when = '';
      if (t.startMin != null) {
        if (taskOccursOn(t, day) && !done(day)) {
          at = zonedMs(day, t.startMin - r.offsetMin, tz);
          when = `${hhmm(t.startMin)} 시작 · ${offsetLabel(r.offsetMin)}`;
        }
      } else if (t.dueDate === day && !done(t.repeat === 'none' ? t.date : day)) {
        at = zonedMs(day, DUE_DEFAULT_MIN - r.offsetMin, tz);
        when = r.offsetMin >= 1440 ? `마감 ${offsetLabel(r.offsetMin)}` : '오늘 마감';
      }
      if (at != null && at > fromMs && at <= toMs) {
        out.push({ key: `e:${r.id}:${day}`, at, taskId: t.id, title: r.title || t.title, when, day });
      }
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

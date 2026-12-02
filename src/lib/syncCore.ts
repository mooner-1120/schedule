/**
 * 동기화의 순수 로직 (네트워크 없음, 테스트 가능).
 * 앱 데이터를 (kind, id, updatedAt, data) 행으로 펼치고, 서버 행을 "마지막 수정 우선"으로 합친다.
 */
import type { DateKey, PlannerEvent, Reflection, Reminder, Session, Settings, Subject, Task } from '../types';

export type Kind = 'subject' | 'task' | 'event' | 'session' | 'reminder' | 'reflection' | 'settings';

export interface SyncState {
  subjects: Subject[];
  tasks: Task[];
  events: PlannerEvent[];
  sessions: Session[];
  reminders: Reminder[];
  reflections: Record<DateKey, Reflection>;
  settings: Settings;
  settingsUpdatedAt: string;
}

export interface LocalItem { kind: Kind; id: string; updatedAt: string; data: unknown }
export interface RemoteRow { kind: Kind; id: string; data: unknown; deleted: boolean; updated_at: string }
export interface PushRow { kind: Kind; id: string; data: unknown; deleted: boolean; updated_at: string }

const EPOCH = '1970-01-01T00:00:00.000Z';
export const itemKey = (kind: Kind, id: string) => `${kind}:${id}`;
/** ISO 문자열 비교는 같은 형식일 때만 안전하므로 숫자로 비교 */
export const ts = (iso: string) => new Date(iso).getTime();
/** 서버는 '+00:00', 클라이언트는 'Z' 형식이라 비교·저장 전에 같은 형식으로 맞춘다 */
export const norm = (iso: string) => {
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? iso : t.toISOString();
};

export function collect(st: SyncState): Map<string, LocalItem> {
  const m = new Map<string, LocalItem>();
  const put = (kind: Kind, id: string, updatedAt: string | undefined, data: unknown) =>
    m.set(itemKey(kind, id), { kind, id, updatedAt: updatedAt ?? EPOCH, data });
  for (const s of st.subjects) put('subject', s.id, s.updatedAt, s);
  for (const t of st.tasks) put('task', t.id, t.updatedAt, t);
  for (const e of st.events) put('event', e.id, e.updatedAt, e);
  for (const s of st.sessions) put('session', s.id, s.end, s); // 세션은 끝난 뒤 바뀌지 않는다
  for (const r of st.reminders) put('reminder', r.id, r.updatedAt, r);
  for (const r of Object.values(st.reflections)) put('reflection', r.date, r.updatedAt, r);
  put('settings', 'settings', st.settingsUpdatedAt, st.settings);
  return m;
}

/** pushed: 마지막으로 서버와 맞춘 각 항목의 updatedAt */
export function pendingPush(st: SyncState, pushed: Record<string, string>, nowIso: string): PushRow[] {
  const local = collect(st);
  const rows: PushRow[] = [];
  for (const [k, it] of local) {
    if (pushed[k] !== norm(it.updatedAt)) rows.push({ kind: it.kind, id: it.id, data: it.data, deleted: false, updated_at: it.updatedAt });
  }
  // 서버에 있던 것이 로컬에서 사라졌으면 삭제 표시(tombstone)
  for (const k of Object.keys(pushed)) {
    if (local.has(k)) continue;
    const i = k.indexOf(':');
    rows.push({ kind: k.slice(0, i) as Kind, id: k.slice(i + 1), data: null, deleted: true, updated_at: nowIso });
  }
  return rows;
}

export function afterPush(pushed: Record<string, string>, rows: PushRow[]) {
  const next = { ...pushed };
  for (const r of rows) {
    const k = itemKey(r.kind, r.id);
    if (r.deleted) delete next[k];
    else next[k] = norm(r.updated_at);
  }
  return next;
}

/** 서버 행을 로컬 상태에 합친다. 로컬이 더 최신인 항목은 그대로 두어 다음 push 때 올라간다 */
export function mergeRemote(st: SyncState, pushed: Record<string, string>, rows: RemoteRow[]) {
  const local = collect(st);
  const nextPushed = { ...pushed };
  const upserts = new Map<Kind, Map<string, unknown>>();
  const deletes = new Map<Kind, Set<string>>();
  let changed = false;

  for (const r of rows) {
    const k = itemKey(r.kind, r.id);
    const mine = local.get(k);
    if (mine && ts(mine.updatedAt) > ts(r.updated_at)) continue;
    if (r.deleted) {
      if (mine) {
        if (!deletes.has(r.kind)) deletes.set(r.kind, new Set());
        deletes.get(r.kind)!.add(r.id);
        changed = true;
      }
      delete nextPushed[k];
    } else {
      // 같은 수정 시각이면 같은 내용 (jsonb는 키 순서가 바뀌므로 내용 비교는 하지 않는다)
      if (!mine || ts(mine.updatedAt) !== ts(r.updated_at)) {
        if (!upserts.has(r.kind)) upserts.set(r.kind, new Map());
        upserts.get(r.kind)!.set(r.id, r.data);
        changed = true;
      }
      nextPushed[k] = norm(r.updated_at);
    }
  }
  if (!changed) return { state: null, pushed: nextPushed };

  const list = <T extends { id: string }>(kind: Kind, arr: T[]): T[] => {
    const up = upserts.get(kind);
    const del = deletes.get(kind);
    if (!up && !del) return arr;
    const out = arr.filter((x) => !del?.has(x.id)).map((x) => (up?.has(x.id) ? (up.get(x.id) as T) : x));
    if (up) for (const [id, d] of up) if (!arr.some((x) => x.id === id)) out.push(d as T);
    return out;
  };

  const reflections = { ...st.reflections };
  for (const id of deletes.get('reflection') ?? []) delete reflections[id];
  for (const [id, d] of upserts.get('reflection') ?? []) reflections[id] = d as Reflection;

  const settingsRow = upserts.get('settings')?.get('settings') as Settings | undefined;
  const settingsAt = rows.find((r) => r.kind === 'settings' && !r.deleted)?.updated_at;

  return {
    state: {
      subjects: list('subject', st.subjects),
      tasks: list('task', st.tasks),
      events: list('event', st.events),
      sessions: list('session', st.sessions),
      reminders: list('reminder', st.reminders),
      reflections,
      settings: settingsRow ? { ...st.settings, ...settingsRow } : st.settings,
      settingsUpdatedAt: settingsRow && settingsAt ? norm(settingsAt) : st.settingsUpdatedAt,
    } satisfies SyncState,
    pushed: nextPushed,
  };
}

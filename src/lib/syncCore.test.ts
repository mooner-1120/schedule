// node --test src/lib/syncCore.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterPush, mergeRemote, pendingPush, type RemoteRow, type SyncState } from './syncCore.ts';

const T0 = '2026-12-02T00:00:00.000Z';
const T1 = '2026-12-02T01:00:00.000Z';
const T2 = '2026-12-02T02:00:00.000Z';

const base = (): SyncState => ({
  subjects: [{ id: 'seed-math', name: '수학', color: '#0066cc', weeklyGoalMin: 480, updatedAt: T0 }],
  tasks: [{ id: 'a', title: 'A', estimateMin: 30, date: '2026-12-02', repeat: 'none', completions: {}, createdAt: T0, updatedAt: T1 }],
  events: [],
  sessions: [],
  reminders: [],
  reflections: {},
  settings: { focusMin: 25, breakMin: 5, longBreakMin: 15, longBreakEvery: 4, autoStartBreak: true, classReminderMin: 5, sound: true, vibrate: true, theme: 'system', dayStartHour: 7, dayEndHour: 24 },
  settingsUpdatedAt: T0,
});

test('처음엔 모든 항목을 올리고, 올린 뒤엔 바뀐 것만 올린다', () => {
  const st = base();
  const rows = pendingPush(st, {}, T2);
  assert.equal(rows.length, 3); // subject, task, settings
  const pushed = afterPush({}, rows);
  assert.equal(pendingPush(st, pushed, T2).length, 0);
  st.tasks[0] = { ...st.tasks[0], title: 'A2', updatedAt: T2 };
  assert.deepEqual(pendingPush(st, pushed, T2).map((r) => r.id), ['a']);
});

test('로컬에서 지운 항목은 삭제 표시로 올라간다', () => {
  const st = base();
  const pushed = afterPush({}, pendingPush(st, {}, T2));
  st.tasks = [];
  const rows = pendingPush(st, pushed, T2);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].deleted, true);
  assert.equal(afterPush(pushed, rows)['task:a'], undefined);
});

test('서버가 더 최신이면 받아들이고, 로컬이 더 최신이면 로컬 유지', () => {
  const st = base();
  const pushed = afterPush({}, pendingPush(st, {}, T2));
  const newer: RemoteRow = { kind: 'task', id: 'a', deleted: false, updated_at: T2, data: { ...st.tasks[0], title: '서버', updatedAt: T2 } };
  const r1 = mergeRemote(st, pushed, [newer]);
  assert.equal(r1.state!.tasks[0].title, '서버');
  assert.equal(r1.pushed['task:a'], T2);

  const older: RemoteRow = { kind: 'task', id: 'a', deleted: false, updated_at: T0, data: { ...st.tasks[0], title: '옛날' } };
  const r2 = mergeRemote(st, pushed, [older]);
  assert.equal(r2.state, null);
});

test('다른 기기에서 추가·삭제한 항목이 반영된다', () => {
  const st = base();
  const pushed = afterPush({}, pendingPush(st, {}, T2));
  const rows: RemoteRow[] = [
    { kind: 'task', id: 'b', deleted: false, updated_at: T2, data: { id: 'b', title: 'B', estimateMin: 10, date: '2026-12-03', repeat: 'none', completions: {}, createdAt: T2, updatedAt: T2 } },
    { kind: 'task', id: 'a', deleted: true, updated_at: T2, data: null },
    { kind: 'reflection', id: '2026-12-02', deleted: false, updated_at: T2, data: { date: '2026-12-02', text: '좋았다', updatedAt: T2 } },
    { kind: 'settings', id: 'settings', deleted: false, updated_at: T2, data: { ...st.settings, focusMin: 50 } },
  ];
  const { state, pushed: p2 } = mergeRemote(st, pushed, rows);
  assert.deepEqual(state!.tasks.map((t) => t.id), ['b']);
  assert.equal(state!.reflections['2026-12-02'].text, '좋았다');
  assert.equal(state!.settings.focusMin, 50);
  assert.equal(state!.settingsUpdatedAt, T2);
  // 합친 뒤에는 다시 올릴 것이 없다
  assert.equal(pendingPush(state!, p2, T2).length, 0);
});

test('서버 시각 형식(+00:00)·키 순서가 달라도 다시 올리지 않는다', () => {
  const st = base();
  const pushed = afterPush({}, pendingPush(st, {}, T2));
  const t = st.tasks[0];
  const reordered = Object.fromEntries(Object.entries(t).reverse());
  const row: RemoteRow = { kind: 'task', id: 'a', deleted: false, updated_at: '2026-12-02T01:00:00+00:00', data: reordered };
  const { state, pushed: p2 } = mergeRemote(st, pushed, [row]);
  assert.equal(state, null);
  assert.equal(pendingPush(st, p2, T2).length, 0);
  // 새 기기: 로컬에 없던 항목을 받은 뒤에도 다시 올리지 않는다
  const fresh = { ...st, tasks: [] };
  const m = mergeRemote(fresh, {}, [row]);
  assert.equal(pendingPush(m.state!, m.pushed, T2).filter((r) => r.kind === 'task').length, 0);
});

test('같은 행을 다시 받아도 변화 없음(멱등)', () => {
  const st = base();
  const pushed = afterPush({}, pendingPush(st, {}, T2));
  const same: RemoteRow = { kind: 'task', id: 'a', deleted: false, updated_at: T1, data: st.tasks[0] };
  assert.equal(mergeRemote(st, pushed, [same]).state, null);
});

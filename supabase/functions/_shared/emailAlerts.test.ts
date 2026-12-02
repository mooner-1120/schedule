// deno test supabase/functions/_shared/emailAlerts.test.ts
import { assertEquals } from 'jsr:@std/assert@1';
import { dayKeyInTz, emailAlertsBetween, zonedMs, type ReminderLike, type TaskLike } from './emailAlerts.ts';

const SEOUL = 'Asia/Seoul';
const NY = 'America/New_York';

Deno.test('zonedMs: 서울 2026-12-02 14:00 = 05:00Z', () => {
  assertEquals(new Date(zonedMs('2026-12-02', 14 * 60, SEOUL)).toISOString(), '2026-12-02T05:00:00.000Z');
});

Deno.test('zonedMs: 음수 분은 전날로 넘어간다', () => {
  assertEquals(new Date(zonedMs('2026-12-02', -30, SEOUL)).toISOString(), '2026-12-01T14:30:00.000Z');
});

Deno.test('zonedMs: 뉴욕 일광절약시간 전후', () => {
  assertEquals(new Date(zonedMs('2026-03-07', 9 * 60, NY)).toISOString(), '2026-03-07T14:00:00.000Z'); // EST
  assertEquals(new Date(zonedMs('2026-03-09', 9 * 60, NY)).toISOString(), '2026-03-09T13:00:00.000Z'); // EDT
});

Deno.test('dayKeyInTz', () => {
  const ms = Date.parse('2026-12-01T16:00:00Z'); // 서울 12-02 01:00
  assertEquals(dayKeyInTz(ms, SEOUL), '2026-12-02');
  assertEquals(dayKeyInTz(ms, NY), '2026-12-01');
});

const task = (p: Partial<TaskLike>): TaskLike => ({ id: 't1', title: '수학 3단원', date: '2026-12-02', repeat: 'none', completions: {}, ...p });
const rem = (p: Partial<ReminderLike> = {}): ReminderLike => ({ id: 'r1', enabled: true, email: true, target: { type: 'task', id: 't1' }, offsetMin: 10, ...p });

Deno.test('시작 10분 전 알림이 창 안에 들어오면 한 건', () => {
  const at = zonedMs('2026-12-02', 14 * 60 - 10, SEOUL);
  const out = emailAlertsBetween([task({ startMin: 14 * 60 })], [rem()], at - 60_000, at, SEOUL);
  assertEquals(out.length, 1);
  assertEquals(out[0].key, 'e:r1:2026-12-02');
  assertEquals(out[0].when, '14:00 시작 · 10분 전');
});

Deno.test('창 밖이거나, 이메일 꺼짐이거나, 완료한 할 일은 보내지 않는다', () => {
  const at = zonedMs('2026-12-02', 14 * 60 - 10, SEOUL);
  const t = task({ startMin: 14 * 60 });
  assertEquals(emailAlertsBetween([t], [rem()], at, at + 60_000, SEOUL).length, 0);
  assertEquals(emailAlertsBetween([t], [rem({ email: false })], at - 60_000, at, SEOUL).length, 0);
  assertEquals(emailAlertsBetween([task({ startMin: 840, completions: { '2026-12-02': true } })], [rem()], at - 60_000, at, SEOUL).length, 0);
});

Deno.test('반복(평일) 할 일은 해당 날짜마다, 주말은 제외', () => {
  const t = task({ startMin: 7 * 60, repeat: 'weekdays', date: '2026-11-30' });
  const from = zonedMs('2026-12-04', 0, SEOUL); // 금
  const to = zonedMs('2026-12-08', 0, SEOUL); // 화 자정
  const out = emailAlertsBetween([t], [rem({ offsetMin: 0 })], from, to, SEOUL);
  assertEquals(out.map((a) => a.day), ['2026-12-04', '2026-12-07']);
});

Deno.test('마감일만 있는 할 일: 하루 전 09:00', () => {
  const t = task({ dueDate: '2026-12-10' });
  const at = zonedMs('2026-12-09', 9 * 60, SEOUL);
  const out = emailAlertsBetween([t], [rem({ offsetMin: 1440 })], at - 1000, at, SEOUL);
  assertEquals(out.length, 1);
  assertEquals(out[0].when, '마감 1일 전');
});

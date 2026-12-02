import { useState } from 'react';
import { SUBJECT_COLORS, useData } from '../store/data';
import { useUi } from '../store/ui';
import type { EventKind, PlannerEvent, Task, TaskRepeat } from '../types';
import { hhmmToMin, minToHHMM, todayKey, WEEKDAY_LABEL, weekday } from '../lib/time';
import { Field, Modal } from './ui';
import { useSync } from '../lib/sync';

const REPEATS: { value: TaskRepeat; label: string }[] = [
  { value: 'none', label: '안 함' },
  { value: 'daily', label: '매일' },
  { value: 'weekdays', label: '평일' },
  { value: 'weekly', label: '매주' },
];

const KINDS: { value: EventKind; label: string }[] = [
  { value: 'class', label: '수업' },
  { value: 'fixed', label: '고정 일정' },
  { value: 'event', label: '일정' },
  { value: 'exam', label: '시험 (D-day)' },
];

export function TaskEditor() {
  const editor = useUi((s) => s.taskEditor);
  const close = useUi((s) => s.close);
  if (!editor) return null;
  return <TaskForm key={editor.id ?? 'new'} id={editor.id} defaults={editor.defaults} onClose={close} />;
}

function TaskForm({ id, defaults, onClose }: { id?: string; defaults?: Partial<Task>; onClose: () => void }) {
  const { subjects, tasks, addTask, updateTask, deleteTask, addReminder, reminders, deleteReminder, updateReminder } = useData();
  const existing = id ? tasks.find((t) => t.id === id) : undefined;
  const base = { ...defaults, ...existing };
  const [title, setTitle] = useState(base.title ?? '');
  const [subjectId, setSubjectId] = useState(base.subjectId ?? subjects[0]?.id ?? '');
  const [estimate, setEstimate] = useState(String(base.estimateMin ?? 30));
  const [date, setDate] = useState(base.date ?? todayKey());
  const [start, setStart] = useState(base.startMin != null ? minToHHMM(base.startMin) : '');
  const [due, setDue] = useState(base.dueDate ?? '');
  const [repeat, setRepeat] = useState<TaskRepeat>(base.repeat ?? 'none');
  const [notes, setNotes] = useState(base.notes ?? '');
  const existingReminder = id ? reminders.find((r) => r.target.type === 'task' && r.target.id === id) : undefined;
  const [remind, setRemind] = useState<string>(existingReminder ? String(existingReminder.offsetMin) : '');
  const [byEmail, setByEmail] = useState(!!existingReminder?.email);
  const signedIn = useSync((s) => !!s.user);
  const syncOff = useSync((s) => s.status === 'off');

  const save = () => {
    if (!title.trim()) return;
    const data = {
      title: title.trim(),
      subjectId: subjectId || undefined,
      estimateMin: Math.max(5, Number(estimate) || 30),
      date,
      startMin: start ? hhmmToMin(start) : undefined,
      dueDate: due || undefined,
      repeat,
      notes: notes.trim() || undefined,
    };
    let taskId = id;
    if (id) updateTask(id, data);
    else taskId = addTask(data);
    // 기존 알림은 id를 유지한 채 고친다 (서버 이메일 중복 발송 방지 키가 알림 id 기준)
    const email = (byEmail && signedIn) || undefined;
    if (remind === '') {
      if (existingReminder) deleteReminder(existingReminder.id);
    } else if (existingReminder) {
      if (existingReminder.offsetMin !== Number(remind) || !!existingReminder.email !== !!email || !existingReminder.enabled)
        updateReminder(existingReminder.id, { offsetMin: Number(remind), email, enabled: true });
    } else if (taskId) {
      addReminder({ title: '', enabled: true, target: { type: 'task', id: taskId }, offsetMin: Number(remind), email });
    }
    onClose();
  };

  return (
    <Modal
      title={id ? '할 일 수정' : '할 일 추가'}
      onClose={onClose}
      footer={
        <>
          {id && (
            <button className="btn-text danger" onClick={() => { deleteTask(id); onClose(); }}>삭제</button>
          )}
          <span className="grow" />
          <button className="btn-secondary" onClick={onClose}>취소</button>
          <button className="btn-primary" onClick={save} disabled={!title.trim()}>저장</button>
        </>
      }
    >
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="할 일">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 수학 문제집 3단원" required />
        </Field>
        <div className="form-row">
          <Field label="과목">
            <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">없음</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="예상 시간(분)">
            <input type="number" min={5} step={5} value={estimate} onChange={(e) => setEstimate(e.target.value)} />
          </Field>
        </div>
        <div className="chips">
          {[15, 30, 45, 60, 90, 120].map((m) => (
            <button type="button" key={m} className={`chip ${Number(estimate) === m ? 'on' : ''}`} onClick={() => setEstimate(String(m))}>{m}분</button>
          ))}
        </div>
        <div className="form-row">
          <Field label={repeat === 'none' ? '날짜' : '시작일'}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label="시작 시각" hint="비워 두면 미배정">
            <input type="time" step={900} value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
        </div>
        <div className="form-row">
          <Field label="마감일">
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          <Field label="반복">
            <select value={repeat} onChange={(e) => setRepeat(e.target.value as TaskRepeat)}>
              {REPEATS.map((r) => <option key={r.value} value={r.value}>{r.label}{r.value === 'weekly' ? ` (${WEEKDAY_LABEL[weekday(date)]})` : ''}</option>)}
            </select>
          </Field>
        </div>
        <Field label="알림" hint={start ? '시작 시각 기준' : due ? '마감일 오전 9시 기준' : '시작 시각이나 마감일을 정하면 울립니다'}>
          <select value={remind} onChange={(e) => setRemind(e.target.value)}>
            <option value="">없음</option>
            <option value="0">정시</option>
            <option value="5">5분 전</option>
            <option value="10">10분 전</option>
            <option value="30">30분 전</option>
            <option value="60">1시간 전</option>
            <option value="1440">하루 전</option>
          </select>
        </Field>
        {remind !== '' && !syncOff && (
          <label className="check-row">
            <input type="checkbox" checked={byEmail && signedIn} disabled={!signedIn} onChange={(e) => setByEmail(e.target.checked)} />
            <span>이메일로도 받기{!signedIn && <small className="muted"> — 설정에서 로그인하면 쓸 수 있어요</small>}</span>
          </label>
        )}
        <Field label="메모">
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export function EventEditor() {
  const editor = useUi((s) => s.eventEditor);
  const close = useUi((s) => s.close);
  if (!editor) return null;
  return <EventForm key={editor.id ?? 'new'} id={editor.id} defaults={editor.defaults} onClose={close} />;
}

function EventForm({ id, defaults, onClose }: { id?: string; defaults?: Partial<PlannerEvent>; onClose: () => void }) {
  const { subjects, events, addEvent, updateEvent, deleteEvent } = useData();
  const existing = id ? events.find((e) => e.id === id) : undefined;
  const base = { ...defaults, ...existing };
  const [title, setTitle] = useState(base.title ?? '');
  const [kind, setKind] = useState<EventKind>(base.kind ?? 'class');
  const [subjectId, setSubjectId] = useState(base.subjectId ?? '');
  const [color, setColor] = useState(base.color ?? SUBJECT_COLORS[0]);
  const [weekly, setWeekly] = useState(base.weekly ?? true);
  const [wd, setWd] = useState(base.weekday ?? 1);
  const [date, setDate] = useState(base.date ?? todayKey());
  const [start, setStart] = useState(minToHHMM(base.startMin ?? 540));
  const [end, setEnd] = useState(minToHHMM(base.endMin ?? 600));

  const invalid = !title.trim() || hhmmToMin(end) <= hhmmToMin(start);
  const save = () => {
    if (invalid) return;
    const data = {
      title: title.trim(), kind, subjectId: subjectId || undefined, color, weekly,
      weekday: weekly ? wd : undefined, date: weekly ? undefined : date,
      startMin: hhmmToMin(start), endMin: hhmmToMin(end),
    };
    if (id) updateEvent(id, data);
    else addEvent(data);
    onClose();
  };

  return (
    <Modal
      title={id ? '일정 수정' : weekly ? '시간표 블록 추가' : '일정 추가'}
      onClose={onClose}
      footer={
        <>
          {id && <button className="btn-text danger" onClick={() => { deleteEvent(id); onClose(); }}>삭제</button>}
          <span className="grow" />
          <button className="btn-secondary" onClick={onClose}>취소</button>
          <button className="btn-primary" onClick={save} disabled={invalid}>저장</button>
        </>
      }
    >
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="이름">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 미적분 강의, 학원, 중간고사" />
        </Field>
        <div className="form-row">
          <Field label="종류">
            <select value={kind} onChange={(e) => {
              const k = e.target.value as EventKind;
              setKind(k);
              if (k === 'exam' || k === 'event') setWeekly(false);
            }}>
              {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </Field>
          <Field label="과목">
            <select value={subjectId} onChange={(e) => {
              setSubjectId(e.target.value);
              const s = subjects.find((x) => x.id === e.target.value);
              if (s) setColor(s.color);
            }}>
              <option value="">없음</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="반복">
          <div className="segmented small">
            <button type="button" className={weekly ? 'on' : ''} onClick={() => setWeekly(true)}>매주 (시간표)</button>
            <button type="button" className={!weekly ? 'on' : ''} onClick={() => setWeekly(false)}>한 번</button>
          </div>
        </Field>
        {weekly ? (
          <div className="weekday-pick">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button type="button" key={d} className={`chip ${wd === d ? 'on' : ''}`} onClick={() => setWd(d)}>{WEEKDAY_LABEL[d]}</button>
            ))}
          </div>
        ) : (
          <Field label="날짜"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        )}
        <div className="form-row">
          <Field label="시작"><input type="time" step={300} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="종료"><input type="time" step={300} value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
        </div>
        <Field label="색상">
          <div className="swatches">
            {SUBJECT_COLORS.map((c) => (
              <button type="button" key={c} className={`swatch ${color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />
            ))}
          </div>
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

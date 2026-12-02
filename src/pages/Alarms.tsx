import { useState } from 'react';
import { useData } from '../store/data';
import { Field, Icon, Modal, PageHead, Empty } from '../components/ui';
import { alertsBetween } from '../lib/alerts';
import { permission, requestPermission, alertUser, unlockAudio } from '../lib/notify';
import { useNow } from '../hooks/engine';
import { dateKey, minToHHMM, shortDate, todayKey, WEEKDAY_LABEL } from '../lib/time';
import type { Reminder } from '../types';

export function Alarms() {
  const st = useData();
  const now = useNow(30_000);
  const [perm, setPerm] = useState(permission());
  const [editing, setEditing] = useState<Reminder | 'new' | null>(null);
  const upcoming = alertsBetween(st, now, now + 7 * 86400000).slice(0, 30);
  const standalone = st.reminders.filter((r) => r.target.type === 'none');
  const linked = st.reminders.filter((r) => r.target.type !== 'none');
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent);
  const standaloneMode = window.matchMedia?.('(display-mode: standalone)').matches;

  const describe = (r: Reminder) => {
    if (r.target.type === 'none') {
      const when = r.days?.length ? (r.days.length === 7 ? '매일' : r.days.map((d) => WEEKDAY_LABEL[d]).join('·')) : r.date ? shortDate(r.date) : '';
      return `${when} ${r.time}`;
    }
    const id = r.target.id;
    const name = r.target.type === 'task' ? st.tasks.find((t) => t.id === id)?.title : st.events.find((e) => e.id === id)?.title;
    return `${name ?? '삭제됨'} · ${r.offsetMin ? `${r.offsetMin >= 1440 ? `${r.offsetMin / 1440}일` : `${r.offsetMin}분`} 전` : '정시'}${r.email ? ' · 이메일' : ''}`;
  };

  return (
    <div className="page">
      <PageHead title="알림" actions={<button className="btn-primary" onClick={() => setEditing('new')}><Icon name="plus" size={16} /> 반복 알림</button>} />

      {perm !== 'granted' && (
        <section className="notice">
          <div>
            <strong>{perm === 'denied' ? '브라우저 알림이 차단되어 있어요' : perm === 'unsupported' ? '이 브라우저는 시스템 알림을 지원하지 않아요' : '알림을 켜면 다른 탭에 있어도 알려 드려요'}</strong>
            <p>
              {perm === 'denied' ? '주소창의 사이트 설정에서 알림을 허용해 주세요. 그동안은 앱 안에서 소리와 배너로 알려 드립니다.'
                : isIOS && !standaloneMode ? 'iPhone·iPad는 공유 버튼 → "홈 화면에 추가"로 설치한 뒤에만 알림이 와요.'
                : '앱이 열려 있는 동안 일정 시작·마감 전, 타이머 종료 때 알려 드립니다.'}
            </p>
          </div>
          {perm === 'default' && (
            <button className="btn-primary" onClick={async () => { unlockAudio(); setPerm(await requestPermission()); }}>알림 허용</button>
          )}
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <h2>다가오는 알림</h2>
          <button className="link" onClick={() => { unlockAudio(); alertUser('테스트 알림', '소리·진동·배너가 이렇게 울려요'); }}>테스트</button>
        </div>
        {upcoming.length ? (
          <ul className="alert-list">
            {upcoming.map((a) => {
              const d = new Date(a.at);
              const k = dateKey(d);
              return (
                <li key={a.key}>
                  <span className="alert-when tabular">
                    <strong>{minToHHMM(d.getHours() * 60 + d.getMinutes())}</strong>
                    <small>{k === todayKey() ? '오늘' : shortDate(k)}</small>
                  </span>
                  <span className="alert-what">{a.title}<small>{a.body}</small></span>
                  <span className="badge">{a.source === 'class' ? '수업 자동' : '알림'}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty title="7일 안에 울릴 알림이 없어요"><p>할 일에 시작 시각과 알림을 정하거나, 시간표를 등록하면 수업 전 알림이 자동으로 생겨요.</p></Empty>
        )}
      </section>

      <section className="card">
        <div className="card-head"><h2>수업 전 자동 알림</h2></div>
        <div className="setting-row">
          <span>시간표의 수업·고정 일정 시작 전</span>
          <select value={st.settings.classReminderMin} onChange={(e) => st.updateSettings({ classReminderMin: Number(e.target.value) })}>
            <option value={0}>끔</option>
            <option value={5}>5분 전</option>
            <option value={10}>10분 전</option>
            <option value={15}>15분 전</option>
            <option value={30}>30분 전</option>
          </select>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>반복 알림</h2><span className="muted small">기상, 복습 리마인더 등</span></div>
        {standalone.length ? (
          <ul className="reminder-list">
            {standalone.map((r) => <ReminderItem key={r.id} r={r} text={describe(r)} onEdit={() => setEditing(r)} />)}
          </ul>
        ) : <Empty title="반복 알림이 없어요" />}
      </section>

      {linked.length > 0 && (
        <section className="card">
          <div className="card-head"><h2>할 일·일정 알림</h2></div>
          <ul className="reminder-list">
            {linked.map((r) => <ReminderItem key={r.id} r={r} text={describe(r)} />)}
          </ul>
        </section>
      )}

      {editing && <ReminderForm r={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ReminderItem({ r, text, onEdit }: { r: Reminder; text: string; onEdit?: () => void }) {
  const { updateReminder, deleteReminder } = useData();
  return (
    <li className={r.enabled ? '' : 'off'}>
      <button className="reminder-main" onClick={onEdit} disabled={!onEdit}>
        <strong>{r.title || (r.target.type === 'task' ? '할 일 알림' : r.target.type === 'event' ? '일정 알림' : '알림')}</strong>
        <small>{text}</small>
      </button>
      <label className="toggle" aria-label="켜기/끄기">
        <input type="checkbox" checked={r.enabled} onChange={(e) => updateReminder(r.id, { enabled: e.target.checked })} />
        <span />
      </label>
      <button className="icon-btn" onClick={() => deleteReminder(r.id)} aria-label="삭제"><Icon name="trash" size={18} /></button>
    </li>
  );
}

function ReminderForm({ r, onClose }: { r?: Reminder; onClose: () => void }) {
  const { addReminder, updateReminder } = useData();
  const [title, setTitle] = useState(r?.title ?? '');
  const [time, setTime] = useState(r?.time ?? '07:00');
  const [days, setDays] = useState<number[]>(r?.days ?? [1, 2, 3, 4, 5]);
  const save = () => {
    const data = { title: title.trim() || '알림', time, days, enabled: true, target: { type: 'none' } as const, offsetMin: 0, date: days.length ? undefined : todayKey() };
    if (r) updateReminder(r.id, data);
    else addReminder(data);
    onClose();
  };
  return (
    <Modal title={r ? '알림 수정' : '반복 알림'} onClose={onClose} footer={<><span className="grow" /><button className="btn-secondary" onClick={onClose}>취소</button><button className="btn-primary" onClick={save}>저장</button></>}>
      <div className="form">
        <Field label="이름"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 기상, 영단어 복습" /></Field>
        <Field label="시각"><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        <Field label="요일" hint="하나도 고르지 않으면 오늘 한 번만 울려요">
          <div className="weekday-pick">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button type="button" key={d} className={`chip ${days.includes(d) ? 'on' : ''}`} onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>{WEEKDAY_LABEL[d]}</button>
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  );
}

import { useRef, useState } from 'react';
import { exportData, SUBJECT_COLORS, useData, type ExportData } from '../store/data';
import { Icon, PageHead } from '../components/ui';
import { Account } from '../components/Account';
import { useSync } from '../lib/sync';
import { toast } from '../lib/notify';
import { dateKey, durationLabel, minToHHMM, todayKey } from '../lib/time';
import type { ThemePref } from '../types';

const download = (name: string, text: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export function Settings() {
  const st = useData();
  const { settings, subjects, updateSettings } = st;
  const fileRef = useRef<HTMLInputElement>(null);
  const [newName, setNewName] = useState('');

  const num = (k: keyof typeof settings, min: number, max: number) => (
    <input type="number" min={min} max={max} value={settings[k] as number} onChange={(e) => updateSettings({ [k]: Math.min(max, Math.max(min, Number(e.target.value) || min)) })} />
  );

  const exportCsv = () => {
    const rows = [['date', 'start', 'end', 'minutes', 'type', 'subject', 'task']];
    for (const s of [...st.sessions].sort((a, b) => a.start.localeCompare(b.start))) {
      const d = new Date(s.start);
      const e = new Date(s.end);
      rows.push([
        dateKey(d), minToHHMM(d.getHours() * 60 + d.getMinutes()), minToHHMM(e.getHours() * 60 + e.getMinutes()),
        String(Math.round((e.getTime() - d.getTime()) / 60000)), s.type,
        subjects.find((x) => x.id === s.subjectId)?.name ?? '', st.tasks.find((x) => x.id === s.taskId)?.title ?? '',
      ]);
    }
    const csv = '﻿' + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    download(`study-sessions-${todayKey()}.csv`, csv, 'text/csv');
  };

  const importJson = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as ExportData;
      if (data.version !== 1 || !Array.isArray(data.tasks)) throw new Error('형식이 맞지 않아요');
      if (!confirm('현재 데이터를 가져온 파일로 바꿀까요? 지금 데이터는 사라집니다.')) return;
      st.importAll(data);
      toast('가져오기 완료', `할 일 ${data.tasks.length}개, 세션 ${data.sessions.length}개`);
    } catch (e) {
      toast('가져오기 실패', (e as Error).message);
    }
  };

  return (
    <div className="page">
      <PageHead title="설정" />

      <section className="card">
        <div className="card-head"><h2>과목</h2><span className="muted small">이름 · 색상 · 주간 목표 시간</span></div>
        <ul className="subject-edit">
          {subjects.map((s) => (
            <li key={s.id}>
              <input className="color-in" type="color" value={s.color} onChange={(e) => st.updateSubject(s.id, { color: e.target.value })} aria-label={`${s.name} 색상`} />
              <input value={s.name} onChange={(e) => st.updateSubject(s.id, { name: e.target.value })} aria-label="과목 이름" />
              <label className="goal-in">
                <input type="number" min={0} step={30} value={s.weeklyGoalMin} onChange={(e) => st.updateSubject(s.id, { weeklyGoalMin: Math.max(0, Number(e.target.value) || 0) })} aria-label="주간 목표(분)" />
                <span>분/주 <small className="muted">({durationLabel(s.weeklyGoalMin)})</small></span>
              </label>
              <button className="icon-btn" onClick={() => confirm(`"${s.name}" 과목을 삭제할까요? 기록은 "과목 없음"으로 남아요.`) && st.deleteSubject(s.id)} aria-label="삭제"><Icon name="trash" size={18} /></button>
            </li>
          ))}
        </ul>
        <form className="quick-add" onSubmit={(e) => { e.preventDefault(); if (!newName.trim()) return; st.addSubject({ name: newName.trim(), color: SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length], weeklyGoalMin: 300 }); setNewName(''); }}>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="새 과목 이름" />
          <button className="btn-primary sm" disabled={!newName.trim()}>추가</button>
        </form>
      </section>

      <section className="card">
        <div className="card-head"><h2>타이머</h2></div>
        <div className="setting-row"><span>집중 (분)</span>{num('focusMin', 1, 180)}</div>
        <div className="setting-row"><span>짧은 휴식 (분)</span>{num('breakMin', 1, 60)}</div>
        <div className="setting-row"><span>긴 휴식 (분)</span>{num('longBreakMin', 1, 90)}</div>
        <div className="setting-row"><span>긴 휴식 주기 (집중 횟수)</span>{num('longBreakEvery', 0, 12)}</div>
        <label className="setting-row"><span>집중 후 휴식 자동 시작</span><Toggle checked={settings.autoStartBreak} onChange={(v) => updateSettings({ autoStartBreak: v })} /></label>
        <label className="setting-row"><span>종료 소리</span><Toggle checked={settings.sound} onChange={(v) => updateSettings({ sound: v })} /></label>
        <label className="setting-row"><span>진동 (지원 기기)</span><Toggle checked={settings.vibrate} onChange={(v) => updateSettings({ vibrate: v })} /></label>
      </section>

      <section className="card">
        <div className="card-head"><h2>화면</h2></div>
        <div className="setting-row">
          <span>테마</span>
          <select value={settings.theme} onChange={(e) => updateSettings({ theme: e.target.value as ThemePref })}>
            <option value="system">시스템 설정</option>
            <option value="light">라이트</option>
            <option value="dark">다크</option>
          </select>
        </div>
        <div className="setting-row"><span>캘린더 시작 시각</span>{num('dayStartHour', 0, 12)}</div>
        <div className="setting-row"><span>캘린더 종료 시각</span>{num('dayEndHour', 13, 24)}</div>
      </section>

      <section className="card">
        <div className="card-head"><h2>계정과 동기화</h2></div>
        <Account />
      </section>

      <section className="card">
        <div className="card-head"><h2>데이터</h2></div>
        <div className="row gap wrap">
          <button className="btn-secondary" onClick={() => download(`study-planner-${todayKey()}.json`, JSON.stringify(exportData(st), null, 2), 'application/json')}><Icon name="download" size={16} /> 전체 백업 (JSON)</button>
          <button className="btn-secondary" onClick={exportCsv}><Icon name="download" size={16} /> 공부 기록 (CSV)</button>
          <button className="btn-secondary" onClick={() => fileRef.current?.click()}>백업 가져오기</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ''; }} />
        </div>
        <button className="btn-text danger" onClick={() => confirm(useSync.getState().user ? '모든 할 일, 일정, 기록을 이 기기와 계정(모든 기기)에서 지울까요? 되돌릴 수 없어요.' : '모든 할 일, 일정, 기록을 지울까요? 되돌릴 수 없어요.') && st.resetAll()}>모든 데이터 초기화</button>
      </section>
    </div>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <span className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </span>
  );
}

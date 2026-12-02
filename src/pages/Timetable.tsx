import { useState } from 'react';
import { useData } from '../store/data';
import { useUi } from '../store/ui';
import { Icon, PageHead } from '../components/ui';
import { minToHHMM, WEEKDAY_LABEL } from '../lib/time';

const HOUR_PX = 56;

export function Timetable() {
  const { events, settings } = useData();
  const openEvent = useUi((s) => s.openEvent);
  const [weekend, setWeekend] = useState(() => events.some((e) => e.weekly && (e.weekday === 0 || e.weekday === 6)));
  const days = weekend ? [1, 2, 3, 4, 5, 6, 0] : [1, 2, 3, 4, 5];
  const blocks = events.filter((e) => e.weekly);
  const minStart = Math.min(settings.dayStartHour * 60, ...blocks.map((b) => b.startMin));
  const startH = Math.floor(minStart / 60);
  const endH = Math.max(Math.min(settings.dayEndHour, 22), ...blocks.map((b) => Math.ceil(b.endMin / 60)));
  const hours = Array.from({ length: endH - startH }, (_, i) => startH + i);
  const total = blocks.reduce((a, b) => a + (b.endMin - b.startMin), 0);

  return (
    <div className="page wide">
      <PageHead
        title="시간표"
        sub={`주간 고정 일정 ${blocks.length}개 · 주 ${Math.round(total / 60)}시간`}
        actions={
          <>
            <button className="btn-secondary no-print" onClick={() => window.print()}><Icon name="download" size={16} /> 인쇄·PDF</button>
            <button className="btn-primary no-print" onClick={() => openEvent(undefined, { weekly: true, kind: 'class', weekday: 1, startMin: 540, endMin: 600 })}><Icon name="plus" size={16} /> 블록</button>
          </>
        }
      />
      <div className="toolbar no-print">
        <p className="hint">빈 칸을 누르면 그 시각에 수업·고정 일정 블록을 추가해요. 여기 등록한 시간은 스케줄러에서 "이미 찬 시간"으로 보입니다.</p>
        <label className="switch-row"><input type="checkbox" checked={weekend} onChange={(e) => setWeekend(e.target.checked)} /> 주말 표시</label>
      </div>
      <div className="scroll-x">
        <div className="tt" style={{ ['--cols' as string]: days.length }}>
          <div className="tt-corner" />
          {days.map((d) => <div key={d} className="tt-day">{WEEKDAY_LABEL[d]}</div>)}
          <div className="tt-gutter">
            {hours.map((h) => <div key={h} style={{ height: HOUR_PX }}>{h}</div>)}
          </div>
          {days.map((d) => (
            <div
              key={d}
              className="tt-col"
              style={{ height: hours.length * HOUR_PX }}
              onClick={(e) => {
                if (e.target !== e.currentTarget) return;
                const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                const s = startH * 60 + Math.floor(((y / HOUR_PX) * 60) / 30) * 30;
                openEvent(undefined, { weekly: true, kind: 'class', weekday: d, startMin: s, endMin: s + 60 });
              }}
            >
              {hours.map((h) => <div key={h} className="tg-line" style={{ top: (h - startH) * HOUR_PX }} />)}
              {blocks.filter((b) => b.weekday === d).map((b) => (
                <button
                  key={b.id}
                  className="tt-block"
                  style={{ top: ((b.startMin - startH * 60) / 60) * HOUR_PX, height: ((b.endMin - b.startMin) / 60) * HOUR_PX - 3, ['--c' as string]: b.color }}
                  onClick={() => openEvent(b.id)}
                >
                  <strong>{b.title}</strong>
                  <span>{minToHHMM(b.startMin)}–{minToHHMM(b.endMin)}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

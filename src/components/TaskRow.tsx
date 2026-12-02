import { isTaskDone, subjectById, useData } from '../store/data';
import { useTimer } from '../store/timer';
import { useUi } from '../store/ui';
import type { DateKey, PlannerEvent, Task } from '../types';
import { durationLabel, minToHHMM } from '../lib/time';
import { Icon, SubjectTag } from './ui';

/** 할 일 한 줄: 완료 체크 · 정보 · 시작 버튼 (할 일 → 타이머 시작까지 클릭 1번) */
export function TaskRow({ task, day, actualMin, draggable }: { task: Task; day: DateKey; actualMin?: number; draggable?: boolean }) {
  const subjects = useData((s) => s.subjects);
  const toggle = useData((s) => s.toggleTask);
  const openTask = useUi((s) => s.openTask);
  const timer = useTimer();
  const done = isTaskDone(task, day);
  const running = timer.active && timer.taskId === task.id;
  const subject = subjectById(subjects, task.subjectId);

  return (
    <li
      className={`task-row ${done ? 'done' : ''} ${running ? 'running' : ''}`}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/task', task.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      <button className={`check ${done ? 'on' : ''}`} onClick={() => toggle(task.id, day)} aria-label={done ? '완료 취소' : '완료'} aria-pressed={done}>
        {done && <Icon name="check" size={14} />}
      </button>
      <button className="task-info" onClick={() => openTask(task.id)}>
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          <SubjectTag subject={subject} />
          {task.startMin != null && <span>{minToHHMM(task.startMin)}</span>}
          <span>
            {actualMin != null && actualMin >= 1 ? `${durationLabel(actualMin)} / ` : ''}
            {durationLabel(task.estimateMin)}
          </span>
          {task.repeat !== 'none' && <span className="muted">반복</span>}
        </span>
      </button>
      {!done && (
        running ? (
          <button className="pill-btn sm on" onClick={() => (timer.startedAt ? timer.pause() : timer.resume())}>
            {!timer.startedAt ? '계속' : timer.phase === 'break' ? '휴식 중' : '진행 중'}
          </button>
        ) : (
          <button className="pill-btn sm" onClick={() => timer.start({ taskId: task.id })} aria-label={`${task.title} 타이머 시작`}>
            <Icon name="play" size={12} /> 시작
          </button>
        )
      )}
    </li>
  );
}

/** 하루의 빈 시간: 시간표·일정 블록을 뺀 30분 이상 구간 */
export function freeSlots(events: PlannerEvent[], startMin: number, endMin: number, minLen = 30) {
  const busy = events
    .map((e) => [Math.max(e.startMin, startMin), Math.min(e.endMin, endMin)] as const)
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let cur = startMin;
  for (const [a, b] of busy) {
    if (a - cur >= minLen) out.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (endMin - cur >= minLen) out.push([cur, endMin]);
  return out;
}

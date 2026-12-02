import { create } from 'zustand';
import type { PlannerEvent, Task } from '../types';

interface UiState {
  taskEditor: { id?: string; defaults?: Partial<Task> } | null;
  eventEditor: { id?: string; defaults?: Partial<PlannerEvent> } | null;
  openTask: (id?: string, defaults?: Partial<Task>) => void;
  openEvent: (id?: string, defaults?: Partial<PlannerEvent>) => void;
  close: () => void;
}

export const useUi = create<UiState>()((set) => ({
  taskEditor: null,
  eventEditor: null,
  openTask: (id, defaults) => set({ taskEditor: { id, defaults }, eventEditor: null }),
  openEvent: (id, defaults) => set({ eventEditor: { id, defaults }, taskEditor: null }),
  close: () => set({ taskEditor: null, eventEditor: null }),
}));

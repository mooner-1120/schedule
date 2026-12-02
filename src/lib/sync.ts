import { create } from 'zustand';
import type { User } from '@supabase/supabase-js';
import { appUrl, supabase } from './supabase';
import { useData } from '../store/data';
import { afterPush, mergeRemote, pendingPush, type RemoteRow, type SyncState } from './syncCore';

/**
 * 로그인 시 기기 간 동기화.
 *  push: 마지막 동기화 이후 바뀐 항목을 서버에 올림 (서버가 더 최신이면 서버가 무시)
 *  pull: server_at 커서 이후 서버 변경분을 받아 합침
 * 오프라인 충돌은 "마지막 수정 우선".
 */

type Status = 'off' | 'signed-out' | 'idle' | 'syncing' | 'error' | 'offline';

interface SyncUi {
  status: Status;
  user: User | null;
  lastSync: number | null;
  error: string | null;
  emailEnabled: boolean;
  timezone: string;
}

export const useSync = create<SyncUi>()(() => ({
  status: supabase ? 'signed-out' : 'off',
  user: null,
  lastSync: null,
  error: null,
  emailEnabled: true,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul',
}));

interface Meta { userId: string | null; pushed: Record<string, string>; cursor: string | null }
const META_KEY = 'study-planner:sync';
const loadMeta = (): Meta => {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) || 'null');
    if (m && typeof m === 'object') return { userId: m.userId ?? null, pushed: m.pushed ?? {}, cursor: m.cursor ?? null };
  } catch { /* 무시 */ }
  return { userId: null, pushed: {}, cursor: null };
};
let meta = loadMeta();
const saveMeta = () => {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch { /* 저장 실패해도 다음 동기화에서 복구된다 */ }
};

const syncState = (): SyncState => {
  const s = useData.getState();
  return {
    subjects: s.subjects, tasks: s.tasks, events: s.events, sessions: s.sessions,
    reminders: s.reminders, reflections: s.reflections, settings: s.settings, settingsUpdatedAt: s.settingsUpdatedAt,
  };
};

async function push() {
  const rows = pendingPush(syncState(), meta.pushed, new Date().toISOString());
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const { error } = await supabase!.rpc('planner_push_items', { rows: chunk });
    if (error) throw error;
    meta.pushed = afterPush(meta.pushed, chunk);
    saveMeta();
  }
}

async function pull() {
  // 트랜잭션 커밋 순서 차이로 놓치지 않도록 커서를 조금 겹쳐 읽는다 (합치기는 멱등)
  let cursor = meta.cursor ? new Date(new Date(meta.cursor).getTime() - 5000).toISOString() : null;
  for (;;) {
    let q = supabase!.from('planner_items').select('kind,id,data,deleted,updated_at,server_at').order('server_at').limit(1000);
    if (cursor) q = q.gt('server_at', cursor);
    const { data, error } = await q;
    if (error) throw error;
    if (!data?.length) break;
    const { state, pushed } = mergeRemote(syncState(), meta.pushed, data as RemoteRow[]);
    meta.pushed = pushed;
    if (state) {
      applying = true;
      useData.setState(state);
      applying = false;
    }
    cursor = data[data.length - 1].server_at as string;
    if (!meta.cursor || new Date(cursor) > new Date(meta.cursor)) meta.cursor = cursor;
    saveMeta();
    if (data.length < 1000) break;
  }
}

let running: Promise<void> | null = null;
let again = false;
let applying = false;

export function syncNow(): Promise<void> {
  if (!supabase || !useSync.getState().user) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    if (!navigator.onLine) {
      useSync.setState({ status: 'offline' });
      return;
    }
    useSync.setState({ status: 'syncing', error: null });
    try {
      do {
        again = false;
        await push(); // 로컬 삭제가 pull로 되살아나지 않게 push 먼저
        await pull();
      } while (again);
      useSync.setState({ status: 'idle', lastSync: Date.now() });
    } catch (e) {
      useSync.setState({ status: 'error', error: (e as Error).message ?? String(e) });
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

let debounce: ReturnType<typeof setTimeout> | undefined;
const schedule = () => {
  if (applying) return;
  clearTimeout(debounce);
  debounce = setTimeout(() => void syncNow(), 1500);
};

async function onUser(user: User | null) {
  useSync.setState({ user, status: user ? 'idle' : 'signed-out' });
  if (!user) return;
  if (meta.userId !== user.id) {
    // 이 기기에서 처음 쓰는 계정: 지금 로컬 데이터는 전부 이 계정에 합친다
    meta = { userId: user.id, pushed: {}, cursor: null };
    saveMeta();
  }
  await loadProfile();
  await syncNow();
}

async function loadProfile() {
  const tz = useSync.getState().timezone;
  const { data } = await supabase!.from('planner_profiles').select('timezone,email_enabled').maybeSingle();
  if (!data) {
    // 로그인 이벤트가 겹쳐 두 번 불려도 충돌하지 않게 upsert
    await supabase!.from('planner_profiles').upsert({ user_id: useSync.getState().user!.id, timezone: tz }, { onConflict: 'user_id', ignoreDuplicates: true });
  } else {
    useSync.setState({ emailEnabled: data.email_enabled });
    if (data.timezone !== tz) await supabase!.from('planner_profiles').update({ timezone: tz, updated_at: new Date().toISOString() }).eq('user_id', useSync.getState().user!.id);
  }
}

export async function setEmailEnabled(v: boolean) {
  const user = useSync.getState().user;
  if (!supabase || !user) return;
  useSync.setState({ emailEnabled: v });
  const { error } = await supabase.from('planner_profiles').update({ email_enabled: v, updated_at: new Date().toISOString() }).eq('user_id', user.id);
  if (error) useSync.setState({ emailEnabled: !v, error: error.message });
}

export async function sendLoginEmail(email: string) {
  if (!supabase) throw new Error('서버가 설정되지 않았어요');
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: appUrl() } });
  if (error) throw error;
}

export async function verifyCode(email: string, token: string) {
  if (!supabase) throw new Error('서버가 설정되지 않았어요');
  const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw error;
}

export async function signOut() {
  if (!supabase) return;
  await syncNow();
  await supabase.auth.signOut();
  // 데이터는 이 기기에 남겨 둔다. 다른 계정으로 로그인하면 그 계정에 합쳐진다.
}

let started = false;
export function startSync() {
  if (!supabase || started) return;
  started = true;
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
      // 콜백 안에서 supabase 호출을 바로 하면 교착될 수 있어 한 틱 미룬다
      setTimeout(() => void onUser(session?.user ?? null), 0);
      // 로그인 링크로 돌아온 ?code= 를 주소에서 지운다
      if (event === 'SIGNED_IN' && window.location.search.includes('code=')) {
        history.replaceState(null, '', window.location.pathname + window.location.hash);
      }
    }
  });
  useData.subscribe(schedule);
  setInterval(() => void syncNow(), 60_000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void syncNow());
  window.addEventListener('online', () => void syncNow());
}

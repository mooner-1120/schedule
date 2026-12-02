import { useData } from '../store/data';

export const notifySupported = () => typeof window !== 'undefined' && 'Notification' in window;

export const permission = (): NotificationPermission | 'unsupported' =>
  notifySupported() ? Notification.permission : 'unsupported';

export async function requestPermission() {
  if (!notifySupported()) return 'unsupported' as const;
  return Notification.requestPermission();
}

let ctx: AudioContext | null = null;
const audio = () => {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};

/** 사용자 첫 조작에서 오디오를 깨워 둔다(브라우저 자동재생 정책) */
export const unlockAudio = () => {
  audio();
};

export function chime(times = 3) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + 0.02;
  for (let i = 0; i < times; i++) {
    for (const [freq, dt] of [[880, 0], [1318.5, 0.16]] as const) {
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      const s = t0 + i * 0.7 + dt;
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.25, s + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.5);
      o.connect(g).connect(a.destination);
      o.start(s);
      o.stop(s + 0.55);
    }
  }
}

/** 소리·진동·시스템 알림을 설정에 맞게 함께 울린다 */
export function alertUser(title: string, body: string, tag?: string) {
  const { sound, vibrate } = useData.getState().settings;
  if (sound) chime();
  if (vibrate && 'vibrate' in navigator) navigator.vibrate([200, 100, 200, 100, 300]);
  if (notifySupported() && Notification.permission === 'granted') {
    const opts: NotificationOptions = { body, tag, icon: `${import.meta.env.BASE_URL}icon-192.png`, badge: `${import.meta.env.BASE_URL}icon-192.png` };
    // 설치형(PWA)에서는 서비스 워커 알림이 더 안정적이다
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready.then((r) => r.showNotification(title, opts)).catch(() => new Notification(title, opts));
    } else {
      try {
        new Notification(title, opts);
      } catch {
        /* 일부 모바일 브라우저는 생성자를 막는다 */
      }
    }
  }
  toast(title, body);
}

/* ---- 앱 내 알림 보조(권한이 없거나 iOS 미설치일 때도 보이도록) ---- */
type ToastItem = { id: number; title: string; body: string };
let listeners: ((t: ToastItem[]) => void)[] = [];
let items: ToastItem[] = [];
let seq = 0;

export function toast(title: string, body = '') {
  const id = ++seq;
  items = [...items, { id, title, body }].slice(-4);
  listeners.forEach((l) => l(items));
  setTimeout(() => dismissToast(id), 8000);
}
export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  listeners.forEach((l) => l(items));
}
export function subscribeToasts(l: (t: ToastItem[]) => void) {
  listeners.push(l);
  return () => {
    listeners = listeners.filter((x) => x !== l);
  };
}

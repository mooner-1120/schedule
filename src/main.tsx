import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { unlockAudio } from './lib/notify';
import { startSync } from './lib/sync';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

startSync();

// 첫 조작에서 오디오를 깨워 타이머 종료음이 자동재생 정책에 막히지 않게 한다
window.addEventListener('pointerdown', unlockAudio, { once: true });

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}

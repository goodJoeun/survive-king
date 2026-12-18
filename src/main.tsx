import { Analytics } from '@vercel/analytics/react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { validateContent } from './content';
import './styles.css';
import './mobile.css';

if (import.meta.env.MODE === 'native') {
  void import('./native.css');
  void import('./core/native').then(({ attachNative }) => attachNative());
}

if (import.meta.env.DEV) {
  const errors = validateContent();
  if (errors.length) console.warn(`[content] 데이터 오류 ${errors.length}건\n` + errors.join('\n'));
}

// Phaser 캔버스와 React StrictMode의 이중 마운트가 충돌하지 않도록 StrictMode는 쓰지 않는다.
// Vercel Web Analytics: 쿠키 없이 방문 수를 센다. Vercel 대시보드에서 Analytics를 켜야 모인다. 개발 서버에서는 콘솔에만 찍는다.
createRoot(document.getElementById('root')!).render(
  <>
    <App />
    {import.meta.env.MODE !== 'native' && <Analytics mode={import.meta.env.DEV ? 'development' : 'production'} />}
  </>,
);

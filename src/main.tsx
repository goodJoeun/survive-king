import { createRoot } from 'react-dom/client';
import App from './App';
import { validateContent } from './content';
import './styles.css';
import './mobile.css';

if (import.meta.env.DEV) {
  const errors = validateContent();
  if (errors.length) console.warn(`[content] 데이터 오류 ${errors.length}건\n` + errors.join('\n'));
}

// Phaser 캔버스와 React StrictMode의 이중 마운트가 충돌하지 않도록 StrictMode는 쓰지 않는다.
createRoot(document.getElementById('root')!).render(<App />);

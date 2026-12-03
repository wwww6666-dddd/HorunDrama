import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './design/tokens.css';
import './design/glass.css';
import './design/content.css';
import './design/detail.css';
import './design/play.css';
import './design/danmaku.css';
import './design/feed.css';
import './design/newreleases.css';
import './design/library.css';
import './design/downloads.css';
import './design/mini.css';
import './design/motion.css';
import './design/reward.css';
import './design/share.css';
import './styles.css';
import './design/v2.css';
import './design/toast.css';

const root = document.getElementById('root');
if (root === null) throw new Error('#root 不存在');

// 小窗（?mini=1）：整页黑底、无滚动，避免出现白边
if (location.search.includes('mini=1')) document.documentElement.classList.add('mini-mode');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

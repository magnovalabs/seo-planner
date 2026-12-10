import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';
import '@fontsource-variable/inter-tight';
import './index.css';
import App from './App';
import { boot } from '@/engine/host.js';
import { applyTheme, readTheme } from '@/lib/theme';

applyTheme(readTheme());

boot().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <HashRouter>
        <App />
      </HashRouter>
    </StrictMode>
  );
});

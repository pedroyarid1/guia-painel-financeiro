import '@fontsource-variable/google-sans-flex';
import 'material-symbols/rounded.css';
import './design/tokens.css';
import './design/base.css';
import './design/components/components.css';
import './design/finance/finance.css';
import './design/charts/charts.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

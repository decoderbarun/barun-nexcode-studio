import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initMonacoEnvironment } from './workers/monaco-workers';
import App from './App';
import './styles/globals.css';

initMonacoEnvironment();

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found.');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

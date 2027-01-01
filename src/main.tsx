import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initPwaUpdater } from './lib/pwaUpdate';
import { ErrorBoundary } from './components/ErrorBoundary';
import App from './App';
import './index.css';

initPwaUpdater();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);

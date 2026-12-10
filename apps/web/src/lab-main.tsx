import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts';
import './index.css';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import LabPage from './features/lab/LabPage';

// The stand-alone Scanner Lab: just the card scanner, no router, no game server. Built by `npm run build:lab`.
const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

createRoot(container).render(
  <StrictMode>
    <AppErrorBoundary>
      <LabPage />
    </AppErrorBoundary>
  </StrictMode>,
);

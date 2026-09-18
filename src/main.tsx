import './global.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { DoomHeatmap } from './doom-heatmap';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('index.html has no #root element');
}

createRoot(rootElement).render(
  <StrictMode>
    <DoomHeatmap />
  </StrictMode>
);

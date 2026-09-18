import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    // d3-shape must stay unbundled so vite resolves the exact version viz-engine declares (it needs arc().digits).
    exclude: ['d3-shape'],
  },
});

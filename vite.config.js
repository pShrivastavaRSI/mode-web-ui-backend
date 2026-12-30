import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/loads': 'http://localhost:8787',
      '/create-load-sample': 'http://localhost:8787',
      '/carrier-recommendations': 'http://localhost:8787',
      '/health': 'http://localhost:8787',
      '/api-health': 'http://localhost:8787',
    },
  },
});

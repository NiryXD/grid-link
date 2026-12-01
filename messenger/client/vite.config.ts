import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:4000',
      // Simulated QKD key manager (qkd-sim/server.ts). Absent in production builds, where the
      // QKD family reports itself unavailable and links fall back to ML-KEM + pre-shared key.
      '/qkd': 'http://127.0.0.1:4100',
      '/socket': { target: 'ws://127.0.0.1:4000', ws: true },
    },
  },
});

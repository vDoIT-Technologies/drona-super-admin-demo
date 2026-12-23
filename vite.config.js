import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// /api is only used with VITE_API=live; it is forwarded to the backend.
export default defineConfig({
  plugins: [react()],
  server: { port: 5174, proxy: { '/api': { target: process.env.VITE_API_PROXY || 'http://localhost:4000', changeOrigin: true } } },
});

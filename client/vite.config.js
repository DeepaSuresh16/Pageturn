import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'PAGETURN_');
  const proxy = { '/api': { target: env.PAGETURN_API_TARGET || 'http://127.0.0.1:5000', changeOrigin: true } };
  return {
    plugins: [react()],
    server: { port: 5173, strictPort: true, proxy },
    preview: { port: 5173, strictPort: true, proxy },
    test: { environment: 'jsdom' },
  };
});

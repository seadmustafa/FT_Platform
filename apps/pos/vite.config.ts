import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Në server arka jeton te /arka/; në guaskën Tauri te rrënja. */
export default defineConfig({
  base: process.env.TAURI_ENV_PLATFORM ? '/' : process.env.POS_BASE ?? '/',
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:8080' }, strictPort: true },
});

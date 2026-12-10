import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 3082, strictPort: true },
  preview: { port: 3082, strictPort: true },
  build: { chunkSizeWarningLimit: 1200 },
});

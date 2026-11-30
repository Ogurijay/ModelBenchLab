import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 3078, strictPort: true },
  preview: { port: 3078, strictPort: true },
});

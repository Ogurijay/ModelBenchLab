import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 3077, strictPort: true },
  preview: { port: 3077, strictPort: true },
});

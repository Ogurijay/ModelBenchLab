import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 3081,
    strictPort: true,
  },
  preview: {
    port: 3081,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});

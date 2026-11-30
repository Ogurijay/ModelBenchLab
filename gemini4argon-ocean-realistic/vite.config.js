import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 3074,
    strictPort: true
  },
  preview: {
    port: 3074,
    strictPort: true
  }
});

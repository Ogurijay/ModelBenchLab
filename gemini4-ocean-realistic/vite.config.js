import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 3075,
    strictPort: true
  },
  preview: {
    port: 3075,
    strictPort: true
  }
});

import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 3076,
    strictPort: true
  },
  preview: {
    port: 3076,
    strictPort: true
  }
});

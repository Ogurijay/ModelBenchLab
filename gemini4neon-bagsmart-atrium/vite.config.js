import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 3076,
    strictPort: true,
  },
  preview: {
    port: 3076,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});

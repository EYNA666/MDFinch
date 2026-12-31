import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'resources',
    target: 'es2022',
    assetsInlineLimit: 0,
  },
});

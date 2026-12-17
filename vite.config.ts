import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    watch: {
      awaitWriteFinish: {
        stabilityThreshold: 400,
        pollInterval: 100,
      },
      ignored: ['**/*.jpg', '**/*.jpeg', '**/*.png', '**/dist/**'],
    },
  },
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
});


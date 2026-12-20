/**
 * Vite configuration.
 *
 * The game is a plain static site: `npm run build` emits `dist/` which can be
 * served from any static host. Vitest reads its settings from here too.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the built game also works when opened from a sub-folder.
  base: './',
  build: {
    target: 'es2022',
    // three.js is big; a single chunk is fine for a game this size.
    chunkSizeWarningLimit: 1200,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

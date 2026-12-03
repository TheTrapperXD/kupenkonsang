/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { imagetools } from 'vite-imagetools';

// GitHub Pages serves the site from https://<user>.github.io/kupenkonsang/
export default defineConfig({
  base: '/kupenkonsang/',
  // imagetools converts the raw avatar photos at build time (directives in src/avatars/index.ts).
  // removeMetadata is the default; it's spelled out because dropping EXIF/GPS/camera data is the point.
  // `include` is the default list made case-insensitive: the default skips "photo.JPG", and Vite would then ship
  // the untouched original, metadata and all.
  plugins: [react(), imagetools({ removeMetadata: true, include: /\.(heif|avif|jpe?g|png|tiff|webp|gif)\?.*$/i })],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    // Several engine tests simulate thousands of games (2–3 s each) while the 30,000-game balance test runs in
    // parallel; the default 5 s limit made them time out on a busy machine. They're deterministic, so the timeout
    // only needs to catch hangs.
    testTimeout: 30_000,
  },
});

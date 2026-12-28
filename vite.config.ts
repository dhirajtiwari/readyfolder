import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' makes the static build work on a GitHub Pages subpath, any static host, or a local file preview.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
  },
});

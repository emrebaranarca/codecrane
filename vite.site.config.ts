import { defineConfig } from 'vite';

// The public site (codecrane.tech): one page that runs the real renderer.
export default defineConfig({
  root: 'web',
  base: './',
  server: { fs: { allow: ['..'] } },
  build: { outDir: '../dist-site', emptyOutDir: true },
});

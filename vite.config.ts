import { defineConfig } from 'vite';

// Two pages: the renderer demo (index.html) and the live page the service serves (live.html).
export default defineConfig({
  build: {
    rollupOptions: {
      input: { index: 'index.html', live: 'live.html' },
    },
  },
});

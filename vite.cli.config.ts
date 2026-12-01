import { defineConfig } from 'vite';

// Builds the command-line program to plain JavaScript in lib/.
//
// From source the program runs as TypeScript directly, but Node refuses to do
// that for files inside node_modules, so the published package needs this.
export default defineConfig({
  build: {
    ssr: 'src/core/cli.ts',
    outDir: 'lib',
    emptyOutDir: true,
    target: 'node20',
    minify: false,
    rollupOptions: {
      output: {
        format: 'es',
        entryFileNames: 'cli.js',
        chunkFileNames: 'chunks/[name]-[hash].js',
      },
    },
  },
});

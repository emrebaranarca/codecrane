import { defineConfig } from 'vite';

// Builds the hook as one self-contained file, lib/hook.mjs. `codecrane init`
// copies it into projects, so it must not import anything beside itself.
export default defineConfig({
  build: {
    ssr: 'src/core/hook-entry.ts',
    outDir: 'lib',
    // lib/ already holds the command-line build.
    emptyOutDir: false,
    target: 'node20',
    minify: false,
    rollupOptions: {
      output: {
        format: 'es',
        entryFileNames: 'hook.mjs',
        inlineDynamicImports: true,
      },
    },
  },
});

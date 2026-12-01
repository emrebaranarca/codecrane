import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));

// Bundles the extension, with the core it shares with the command-line program,
// into one CommonJS file. VS Code provides the `vscode` module itself.
export default defineConfig({
  build: {
    ssr: join(here, 'src/extension.ts'),
    outDir: join(here, 'out'),
    emptyOutDir: true,
    target: 'node20',
    minify: false,
    rollupOptions: {
      external: ['vscode'],
      output: {
        format: 'cjs',
        entryFileNames: 'extension.cjs',
        inlineDynamicImports: true,
      },
    },
  },
});

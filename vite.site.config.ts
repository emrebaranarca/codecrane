import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { KIND_NAMES, KINDS, describeKinds } from './src/site/catalog.ts';

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/**
 * The page tells a coding agent how to set CodeCrane up, on the page itself
 * and as plain text at /llms.txt. Both take the list of building types from
 * the catalog, so they cannot fall behind it.
 */
function agentInstructions(): Plugin {
  const llms = (): string => readFileSync(new URL('./web/llms.txt', import.meta.url), 'utf8')
    .replace('{{kinds}}', describeKinds('   '));
  const items = KIND_NAMES
    .map((name) => `<li><code>${name}</code>: ${escape(KINDS[name].fits)}.</li>`)
    .join('\n');
  return {
    name: 'codecrane-agent-instructions',
    transformIndexHtml: (html) => html.replace('<!--kinds-->', items),
    configureServer(server) {
      server.middlewares.use('/llms.txt', (_req, res) => {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end(llms());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'llms.txt', source: llms() });
    },
  };
}

// The public site (codecrane.tech): one page that runs the real renderer.
export default defineConfig({
  root: 'web',
  base: './',
  server: { fs: { allow: ['..'] } },
  build: { outDir: '../dist-site', emptyOutDir: true },
  plugins: [agentInstructions()],
});

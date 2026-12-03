// Build the renderer for Node without opening a browser or a development server.
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { installImageData } from '../src/core/export/image-data.ts';

type SiteModule = typeof import('../src/site/site.ts');
let renderer: Promise<SiteModule> | undefined;

async function bundle(): Promise<SiteModule> {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      ssr: fileURLToPath(new URL('../src/site/site.ts', import.meta.url)),
      write: false,
      minify: false,
    },
  });
  if (!('output' in result)) throw new Error('Expected one renderer bundle.');
  const [entry] = result.output;
  if (entry.type !== 'chunk' || result.output.length !== 1) throw new Error('Expected one renderer chunk.');
  return import(`data:text/javascript;base64,${Buffer.from(entry.code).toString('base64')}`) as Promise<SiteModule>;
}

export async function loadSite(): Promise<{ Site: SiteModule['Site']; close(): Promise<void> }> {
  installImageData();
  const { Site } = await (renderer ??= bundle());
  // Kept for the scripts that used to own a development server.
  return { Site, close: async () => {} };
}

// Loads the renderer into Node, for tests and for making pictures. The
// renderer is written for the browser, so it goes through Vite, and gets the
// one browser class it needs.

import { createServer } from 'vite';

type SiteModule = typeof import('../src/site/site');

class NodeImageData {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }
}

/** The renderer, and a function that must be called when done with it. */
export async function loadSite(): Promise<{ Site: SiteModule['Site']; close(): Promise<void> }> {
  (globalThis as { ImageData?: unknown }).ImageData ??= NodeImageData;
  const vite = await createServer({
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const { Site } = (await vite.ssrLoadModule('/src/site/site.ts')) as SiteModule;
  return { Site, close: () => vite.close() };
}

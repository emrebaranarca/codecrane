// The local service: watches one project and streams its state to the page.

import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import type { ArchetypeId } from '../site/archetype.ts';
import type { ProjectMetrics } from '../site/model.ts';
import { guessArchetype, readBlueprint } from './blueprint.ts';
import { Scanner } from './scan.ts';
import { AGENT_STALE_MS, type Status, agentActive, readStatus } from './status.ts';
import { watchTree } from './watch.ts';

/** What the page receives on every change. */
export interface SiteState {
  name: string;
  files: number;
  loc: number;
  archetype: ArchetypeId;
  /** True when the agent chose the archetype; false when it is the size-based guess. */
  chosen: boolean;
  reason: string | null;
  /** True while a coding agent is at work in the project, as reported by its hooks. */
  agentActive: boolean;
  metrics: ProjectMetrics;
}

export interface ServerOptions {
  /** Project folder to watch. */
  root: string;
  /** Folder holding the built page. */
  staticDir: string;
  /** First port to try. */
  port: number;
}

export interface RunningServer {
  url: string;
  port: number;
  /** The latest state, for callers that do not want to open the stream. */
  state(): SiteState;
  close(): Promise<void>;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};
const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
/** Ports tried after the first one is taken. */
const PORT_TRIES = 20;
/** Keeps idle event streams from being dropped by proxies and sleepy sockets. */
const HEARTBEAT_MS = 25_000;

async function readState(scanner: Scanner): Promise<{ state: SiteState; status: Status }> {
  const [snap, blueprint, status] = await Promise.all([
    scanner.scan(),
    readBlueprint(scanner.root),
    readStatus(scanner.root),
  ]);
  const state: SiteState = {
    name: snap.name,
    files: snap.files,
    loc: snap.loc,
    archetype: blueprint?.archetype ?? guessArchetype(snap.metrics),
    chosen: blueprint !== null,
    reason: blueprint?.reason ?? null,
    agentActive: agentActive(status, Date.now()),
    metrics: { ...snap.metrics, failingTests: status.failingTests },
  };
  return { state, status };
}

function listen(server: Server, port: number, tries: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const onListening = (): void => {
      server.off('error', onError);
      // Ask the server which port it got rather than trusting the one we asked for.
      resolve((server.address() as AddressInfo).port);
    };
    const onError = (err: NodeJS.ErrnoException): void => {
      // Without this, the listener for the failed attempt would fire when a later
      // attempt succeeds, and report the port that was taken.
      server.off('listening', onListening);
      if (err.code === 'EADDRINUSE' && tries > 0) {
        listen(server, port + 1, tries - 1).then(resolve, reject);
      } else {
        reject(err);
      }
    };
    server.once('error', onError);
    server.once('listening', onListening);
    // Loopback only: the page shows file and folder names from the project.
    server.listen(port, '127.0.0.1');
  });
}

export async function startServer(opts: ServerOptions): Promise<RunningServer> {
  const scanner = new Scanner(opts.root);
  const clients = new Set<ServerResponse>();
  let state: SiteState;
  let payload = '';

  // An agent that stops without saying so (a crash, a closed laptop) goes
  // quiet rather than idle. Look again at the moment its last sign of life expires.
  let expiry: NodeJS.Timeout | null = null;
  const watchForSilence = (status: Status): void => {
    if (expiry !== null) clearTimeout(expiry);
    expiry = null;
    if (status.agentAt === null) return;
    const left = status.agentAt + AGENT_STALE_MS - Date.now();
    if (left > 0) expiry = setTimeout(() => void refresh(), left + 50);
  };

  // One scan at a time. A change that lands mid-scan triggers one more afterwards.
  let scanning = false;
  let dirty = false;
  const refresh = async (): Promise<void> => {
    if (scanning) {
      dirty = true;
      return;
    }
    scanning = true;
    try {
      do {
        dirty = false;
        const next = await readState(scanner);
        watchForSilence(next.status);
        const text = JSON.stringify(next.state);
        if (text !== payload) {
          state = next.state;
          payload = text;
          for (const res of clients) res.write(`data: ${payload}\n\n`);
        }
      } while (dirty);
    } catch {
      // A scan that fails (folder briefly unreadable) keeps the last good state.
    } finally {
      scanning = false;
    }
  };

  const first = await readState(scanner);
  state = first.state;
  payload = JSON.stringify(state);
  watchForSilence(first.status);
  const stopWatching = watchTree(scanner.root, () => void refresh());

  const serveFile = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    const rel = pathname === '/' ? 'live.html' : pathname.slice(1);
    const full = normalize(join(opts.staticDir, rel));
    if (full !== opts.staticDir && !full.startsWith(opts.staticDir + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const s = await stat(full);
      if (!s.isFile()) throw new Error('not a file');
      res.writeHead(200, {
        'content-type': MIME[extname(full)] ?? 'application/octet-stream',
        'content-length': s.size,
        'cache-control': 'no-cache',
      });
      createReadStream(full).pipe(res);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    }
  };

  const server = createServer((req, res) => {
    // Refuse requests that reached us under another hostname (DNS rebinding).
    if (!LOCAL_HOST.test(req.headers.host ?? '')) {
      res.writeHead(403).end();
      return;
    }
    if (req.method !== 'GET') {
      res.writeHead(405).end();
      return;
    }
    if (req.url === '/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });
      res.write(`data: ${payload}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (req.url === '/state') {
      res.writeHead(200, { 'content-type': MIME['.json'], 'cache-control': 'no-cache' });
      res.end(payload);
      return;
    }
    void serveFile(req, res);
  });

  const heartbeat = setInterval(() => {
    for (const res of clients) res.write(': ping\n\n');
  }, HEARTBEAT_MS);

  const port = await listen(server, opts.port, PORT_TRIES);
  return {
    url: `http://localhost:${port}`,
    port,
    state: () => state,
    close: () =>
      new Promise((resolve) => {
        clearInterval(heartbeat);
        if (expiry !== null) clearTimeout(expiry);
        stopWatching();
        for (const res of clients) res.end();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

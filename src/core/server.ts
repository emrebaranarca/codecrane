// The local service: watches one project and streams its state to the page.

import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import type { ArchetypeId } from '../site/archetype.ts';
import type { Style } from '../site/catalog.ts';
import type { ProjectMetrics } from '../site/model.ts';
import { guessArchetype, readBlueprint } from './blueprint.ts';
import { connectedAgents } from './init.ts';
import { Scanner } from './scan.ts';
import { AGENT_STALE_MS, agentActive, readStatus } from './status.ts';
import { watchTree } from './watch.ts';

/** What the page receives on every change. */
export interface SiteState {
  name: string;
  /** The project's fingerprint: the number its building's look is drawn from. */
  seed: number;
  files: number;
  loc: number;
  archetype: ArchetypeId;
  /** True when the agent chose the archetype; false when it is the size-based guess. */
  chosen: boolean;
  reason: string | null;
  /** The character the agent chose for the building, by name. Empty when it chose none. */
  style: Style;
  /** True while work is going on: a connected agent says so, or, with none connected, the code is changing. */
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

/** After an edit, work is taken to be going on for this long. Agents pause to think between edits. */
export const ACTIVITY_MS = 2 * 60 * 1000;

/** What the service remembers between scans to tell an edit from no change. */
interface Memory {
  /** The modules as of the last scan, or null before the first. */
  modules: string | null;
  /** When the code last changed while we were watching. */
  editAt: number;
}

async function readState(scanner: Scanner, memory: Memory): Promise<{ state: SiteState; quietAt: number | null }> {
  const [snap, blueprint, status, connected] = await Promise.all([
    scanner.scan(),
    readBlueprint(scanner.root),
    readStatus(scanner.root),
    connectedAgents(scanner.root),
  ]);
  const now = Date.now();
  const modules = JSON.stringify(snap.metrics.modules);
  if (memory.modules !== null && memory.modules !== modules) memory.editAt = now;
  memory.modules = modules;

  // A connected agent says when it starts and stops, which is exact. With none
  // connected, the best sign that someone is working is that the code is changing.
  let active = agentActive(status, now);
  let quietAt = status.agentAt === null ? null : status.agentAt + AGENT_STALE_MS;
  if (connected.length === 0) {
    active = now - memory.editAt < ACTIVITY_MS;
    quietAt = active ? memory.editAt + ACTIVITY_MS : null;
  }
  const state: SiteState = {
    name: snap.name,
    seed: snap.seed,
    files: snap.files,
    loc: snap.loc,
    archetype: blueprint?.archetype ?? guessArchetype(snap.metrics),
    chosen: blueprint !== null,
    reason: blueprint?.reason ?? null,
    style: blueprint?.style ?? {},
    agentActive: active,
    metrics: { ...snap.metrics, failingTests: status.failingTests },
  };
  return { state, quietAt };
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

  const memory: Memory = { modules: null, editAt: -Infinity };

  // "At work" ends by the clock: an agent that stops without saying so (a crash,
  // a closed laptop) goes quiet, and so does a person who stops typing. Look
  // again at the moment the current sign of life runs out.
  let expiry: NodeJS.Timeout | null = null;
  const watchForSilence = (quietAt: number | null): void => {
    if (expiry !== null) clearTimeout(expiry);
    expiry = null;
    if (quietAt === null) return;
    const left = quietAt - Date.now();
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
        const next = await readState(scanner, memory);
        watchForSilence(next.quietAt);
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

  const first = await readState(scanner, memory);
  state = first.state;
  payload = JSON.stringify(state);
  watchForSilence(first.quietAt);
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

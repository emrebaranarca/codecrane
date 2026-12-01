import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { install } from './init.ts';
import { type RunningServer, type SiteState, startServer } from './server.ts';
import { updateStatus } from './status.ts';

/** A port range of our own, away from the default one. */
const PORT = 47_610;

async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'codecrane-server-'));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), text);
  }
  return root;
}

const state = async (url: string): Promise<SiteState> =>
  (await (await fetch(`${url}/state`)).json()) as SiteState;

/** A raw request, for the cases fetch will not let us make (a forged Host header). */
function raw(port: number, path: string, headers: Record<string, string> = {}, method = 'GET'): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
    req.end();
  });
}

/** Read server-sent events until one satisfies `done`, or time runs out. */
async function untilEvent(url: string, done: (s: SiteState) => boolean, act: () => Promise<void>): Promise<SiteState> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 10_000);
  try {
    const res = await fetch(`${url}/events`, { signal: abort.signal });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let acted = false;
    for (;;) {
      const { value, done: ended } = await reader.read();
      if (ended) throw new Error('the event stream ended');
      buffer += decoder.decode(value, { stream: true });
      let cut: number;
      while ((cut = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        if (!block.startsWith('data: ')) continue;
        const s = JSON.parse(block.slice(6)) as SiteState;
        if (done(s)) return s;
        // The first event is the current state. Make the change once we have seen it.
        if (!acted) {
          acted = true;
          await act();
        }
      }
    }
  } finally {
    clearTimeout(timer);
    abort.abort();
  }
}

describe('the local service', () => {
  let staticDir = '';
  let rootA = '';
  let rootB = '';
  let a: RunningServer;
  let b: RunningServer;

  before(async () => {
    process.env.GIT_CEILING_DIRECTORIES = tmpdir();
    staticDir = await mkdtemp(join(tmpdir(), 'codecrane-static-'));
    await writeFile(join(staticDir, 'live.html'), '<!doctype html><title>live</title>');
    rootA = await project({ 'src/a.ts': 'a\nb\nc\n' });
    rootB = await project({ 'lib/b.py': 'x\ny\n' });
    a = await startServer({ root: rootA, staticDir, port: PORT });
    // Asks for the same port. It must move on to the next one and say so.
    b = await startServer({ root: rootB, staticDir, port: PORT });
  });
  after(async () => {
    await a.close();
    await b.close();
    for (const dir of [staticDir, rootA, rootB]) await rm(dir, { recursive: true, force: true });
  });

  test('a taken port moves the second service to the next one, and it reports the port it got', async () => {
    assert.equal(a.port, PORT);
    assert.equal(b.port, PORT + 1);
    assert.equal(b.url, `http://localhost:${PORT + 1}`);
  });

  test('each address answers for its own project', async () => {
    const sa = await state(a.url);
    const sb = await state(b.url);
    assert.equal(sa.name, basename(rootA));
    assert.equal(sa.loc, 3);
    assert.equal(sb.name, basename(rootB));
    assert.equal(sb.loc, 2);
  });

  test('each project has its own fingerprint, the same every time it is asked', async () => {
    const sa = await state(a.url);
    const sb = await state(b.url);
    assert.ok(Number.isInteger(sa.seed) && sa.seed >= 0);
    assert.notEqual(sa.seed, sb.seed);
    assert.equal((await state(a.url)).seed, sa.seed);
    const again = await startServer({ root: rootA, staticDir, port: PORT + 20 });
    try {
      assert.equal(again.state().seed, sa.seed, 'a second service for the same folder agrees');
    } finally {
      await again.close();
    }
  });

  test('serves the page at the root, and with a view in the query', async () => {
    for (const path of ['/', '/?view=window', '/live.html']) {
      const res = await fetch(a.url + path);
      assert.equal(res.status, 200, path);
      assert.match(await res.text(), /<title>live<\/title>/);
    }
  });

  test('refuses what it should', async () => {
    assert.equal(await raw(a.port, '/state', { host: 'evil.example' }), 403, 'another hostname');
    assert.equal(await raw(a.port, '/state', {}, 'POST'), 405, 'a write');
    assert.equal(await raw(a.port, '/missing.js'), 404, 'a missing file');
    // Encoded dots are folded away before we see them, so this stays inside the page folder.
    assert.equal(await raw(a.port, '/%2e%2e/%2e%2e/etc/passwd'), 404, 'encoded dots');
    // Encoded slashes are not, so this one does try to climb out, and is stopped.
    assert.equal(await raw(a.port, '/..%2f..%2fetc%2fpasswd'), 403, 'a path out of the page folder');
  });

  test('an edit reaches a listening page', async () => {
    const s = await untilEvent(
      a.url,
      (s) => s.loc === 6,
      () => writeFile(join(rootA, 'src/more.ts'), 'd\ne\nf\n'),
    );
    assert.equal(s.files, 2);
  });

  test('with no agent connected, editing the code is the sign that someone is working', async () => {
    // rootA was edited a moment ago by the test above; rootB has not been touched.
    assert.equal((await state(a.url)).agentActive, true);
    assert.equal((await state(b.url)).agentActive, false);
    const s = await untilEvent(
      b.url,
      (s) => s.agentActive,
      () => writeFile(join(rootB, 'lib/c.py'), 'z\n'),
    );
    assert.equal(s.loc, 3);
  });

  test('with an agent connected, its hooks decide, and editing alone does not count', async () => {
    const root = await project({ 'src/a.ts': 'a\n' });
    await install(root, { node: 'node', script: null, fallback: 'node hook' }, ['codex'], { note: false });
    const c = await startServer({ root, staticDir, port: PORT + 10 });
    try {
      const edited = await untilEvent(
        c.url,
        (s) => s.loc === 3,
        () => writeFile(join(root, 'src/b.ts'), 'b\nc\n'),
      );
      assert.equal(edited.agentActive, false, 'an edit, but the agent has said nothing');
      const working = await untilEvent(
        c.url,
        (s) => s.agentActive,
        () => updateStatus(root, { failingTests: 3, agentAt: Date.now() }),
      );
      assert.equal(working.metrics.failingTests, 3);
      // The hooks' own files are not counted as code.
      assert.equal(working.loc, 3);
      const stopped = await untilEvent(
        c.url,
        (s) => !s.agentActive,
        () => updateStatus(root, { agentAt: null }),
      );
      assert.equal(stopped.metrics.failingTests, 3, 'stopping does not clear the cracks');
    } finally {
      await c.close();
      await rm(root, { recursive: true, force: true });
    }
  });

  test('failing tests reported by `codecrane test` reach the page with no agent at all', async () => {
    const s = await untilEvent(
      a.url,
      (s) => s.metrics.failingTests === 2,
      () => updateStatus(rootA, { failingTests: 2 }),
    );
    assert.equal(s.loc, 6);
  });

  test('a blueprint changes the building type', async () => {
    assert.equal((await state(b.url)).chosen, false);
    const s = await untilEvent(
      b.url,
      (s) => s.archetype === 'factory',
      async () => {
        await mkdir(join(rootB, '.codecrane'), { recursive: true });
        await writeFile(join(rootB, '.codecrane/blueprint.json'), '{"archetype":"factory","reason":"r"}');
      },
    );
    assert.equal(s.chosen, true);
    assert.equal(s.reason, 'r');
  });

  test('closing frees the port', async () => {
    const c = await startServer({ root: rootB, staticDir, port: PORT + 5 });
    assert.equal(c.port, PORT + 5);
    await c.close();
    const d = await startServer({ root: rootB, staticDir, port: PORT + 5 });
    assert.equal(d.port, PORT + 5);
    await d.close();
  });
});

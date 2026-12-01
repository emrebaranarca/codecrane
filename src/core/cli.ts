#!/usr/bin/env node
// codecrane [folder] [--detach] [--browser|--no-open] [--port N]   watch a project
// codecrane stop [folder]                                          stop watching it
// codecrane init [folder] [--agent LIST] [--remove]                connect coding agents to it
// codecrane hook                                                   called by an agent's hooks

import { execFile, spawn } from 'node:child_process';
import { existsSync, openSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hookScript, packageRoot, pagesDir } from './paths.ts';

const DEFAULT_PORT = 4747;
const ENTRY = fileURLToPath(import.meta.url);
/** How long a background start may take before it is called a failure. */
const START_TIMEOUT_MS = 20_000;

const USAGE = `Usage:
  codecrane [folder] [options]      Show a project as a building that grows with the code.
  codecrane stop [folder]           Stop the building for that project.
  codecrane init [folder]           Connect the coding agents on this machine to that project's building.
  codecrane init [folder] --remove  Undo init.

Options for init:
  --agent LIST  Connect these instead of the ones found: claude, codex, antigravity (comma-separated).

  folder        The project. Defaults to the current folder.

Options for showing a project:
  --detach      Start in the background and return. Stop it later with \`codecrane stop\`.
  --browser     Use a browser tab instead of the floating window.
  --no-open     Show nothing; just serve the page.
  --port N      Port for the local page. Defaults to ${DEFAULT_PORT}; the next free one is used if taken.

  -h, --help    Show this help.
  -v, --version Show the version.
`;

function fail(message: string): never {
  process.stderr.write(`codecrane: ${message}\n\n${USAGE}`);
  process.exit(2);
}

function folder(arg: string | undefined): string {
  const root = arg === undefined ? process.cwd() : resolve(arg);
  if (!existsSync(root) || !statSync(root).isDirectory()) fail(`${root} is not a folder.`);
  return root;
}

function version(): string {
  const pkg = JSON.parse(readFileSync(join(packageRoot(), 'package.json'), 'utf8')) as { version: string };
  return pkg.version;
}

function openBrowser(url: string): void {
  const [cmd, argv] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url]]
        : ['xdg-open', [url]];
  // Failing to open a browser is not worth stopping for: the URL is printed.
  execFile(cmd as string, argv as string[], () => {});
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

interface WatchArgs {
  root: string;
  port: number;
  show: 'window' | 'browser' | 'none';
  detach: boolean;
  /** Set on the background copy that --detach starts. */
  child: boolean;
}

function parseWatch(argv: string[]): WatchArgs {
  const args: WatchArgs = { root: '', port: DEFAULT_PORT, show: 'window', detach: false, child: false };
  let target: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-open') {
      args.show = 'none';
    } else if (a === '--browser') {
      args.show = 'browser';
    } else if (a === '--detach') {
      args.detach = true;
    } else if (a === '--detached-child') {
      args.child = true;
    } else if (a === '--port') {
      args.port = Number(argv[++i]);
      if (!Number.isInteger(args.port) || args.port < 1 || args.port > 65535) {
        fail('--port needs a number from 1 to 65535.');
      }
    } else if (a.startsWith('-')) {
      fail(`unknown option ${a}`);
    } else if (target === undefined) {
      target = a;
    } else {
      fail('only one folder can be shown at a time.');
    }
  }
  args.root = folder(target);
  return args;
}

/** Start a background copy of ourselves, wait until it is serving, and report. */
async function detach(args: WatchArgs): Promise<void> {
  const { ensureStateDir } = await import('./status.ts');
  const { readRun } = await import('./run.ts');
  const log = join(await ensureStateDir(args.root), 'run.log');
  const out = openSync(log, 'w');
  const flags = ['--port', String(args.port), '--detached-child'];
  if (args.show === 'browser') flags.push('--browser');
  if (args.show === 'none') flags.push('--no-open');
  const child = spawn(process.execPath, [...process.execArgv, ENTRY, args.root, ...flags], {
    detached: true,
    stdio: ['ignore', out, out],
  });
  let exited: number | null | undefined;
  child.once('exit', (code) => {
    exited = code;
  });
  child.unref();

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline && exited === undefined) {
    const run = await readRun(args.root);
    if (run !== null && run.pid === child.pid) {
      process.stdout.write(
        `CodeCrane is running in the background for ${args.root}\n` +
          `  ${run.url}\n` +
          'Stop it with: codecrane stop\n',
      );
      return;
    }
    await sleep(150);
  }
  const why = exited === undefined ? 'it did not start in time' : `it exited with code ${exited}`;
  process.stderr.write(`codecrane: could not start in the background (${why}). See ${log}\n`);
  if (exited === undefined) child.kill();
  process.exit(1);
}

async function watch(argv: string[]): Promise<void> {
  const args = parseWatch(argv);
  const { readRun, writeRun, clearRun } = await import('./run.ts');

  const running = await readRun(args.root);
  if (running !== null) {
    process.stdout.write(
      `CodeCrane is already running for ${args.root}\n  ${running.url}\nStop it with: codecrane stop\n`,
    );
    return;
  }
  const staticDir = pagesDir();
  if (!existsSync(join(staticDir, 'live.html'))) {
    process.stderr.write('codecrane: the page is not built yet. Run `npm run build` first.\n');
    process.exit(1);
  }
  if (args.detach) {
    await detach(args);
    return;
  }

  const { startServer } = await import('./server.ts');
  const { openWindow, windowProgram } = await import('./window.ts');
  const { connectedAgents } = await import('./init.ts');
  const server = await startServer({ root: args.root, staticDir, port: args.port });
  await writeRun(args.root, { pid: process.pid, port: server.port, url: server.url });
  const s = server.state();
  process.stdout.write(
    `CodeCrane is watching ${args.root}\n` +
      `  ${s.loc.toLocaleString('en-US')} lines in ${s.files} files, drawn as a ${s.archetype}\n` +
      `  ${server.url}\n`,
  );
  if ((await connectedAgents(args.root)).length === 0) {
    process.stdout.write(
      'Tip: run `codecrane init` here to let the building react to your coding agent (failing tests, agent at work).\n',
    );
  }

  let floating: ReturnType<typeof openWindow> | null = null;
  let stopping = false;
  const stop = (): void => {
    if (stopping) return;
    stopping = true;
    floating?.close();
    void Promise.all([server.close(), clearRun(args.root)]).then(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.on('SIGHUP', stop);
  const how = args.child ? 'Stop it with: codecrane stop' : 'Press Ctrl+C to stop.';

  const program = args.show === 'window' ? windowProgram() : null;
  if (program !== null) {
    floating = openWindow(program, server.url);
    try {
      await floating.ready;
      process.stdout.write(
        'The building is in the corner of your screen. Drag it to move it; right-click it for options.\n' +
          `Quit from its menu. ${how}\n`,
      );
      // Closing the window is how the user says they are done.
      void floating.closed.then(stop);
      return;
    } catch (err) {
      floating = null;
      const why = err instanceof Error ? err.message : String(err);
      process.stderr.write(`codecrane: could not open the floating window (${why}). Using the browser.\n`);
    }
  } else if (args.show === 'window') {
    process.stdout.write('There is no floating window for this system here. Using the browser.\n');
  }
  if (args.show !== 'none') openBrowser(server.url);
  process.stdout.write(`${how}\n`);
}

async function stop(argv: string[]): Promise<void> {
  const unknown = argv.find((a) => a.startsWith('-'));
  if (unknown !== undefined) fail(`unknown option ${unknown}`);
  if (argv.length > 1) fail('stop takes one folder.');
  const root = folder(argv[0]);
  const { readRun, clearRun, isAlive } = await import('./run.ts');
  const run = await readRun(root);
  if (run === null) {
    process.stdout.write(`CodeCrane is not running for ${root}\n`);
    return;
  }
  process.kill(run.pid, 'SIGTERM');
  for (let i = 0; i < 50 && isAlive(run.pid); i++) await sleep(100);
  if (isAlive(run.pid)) process.kill(run.pid, 'SIGKILL');
  await clearRun(root);
  process.stdout.write(`Stopped CodeCrane for ${root}\n`);
}

async function init(argv: string[]): Promise<void> {
  const { AGENT_IDS, detectAgents, install, uninstall } = await import('./init.ts');
  let remove = false;
  let picked: string[] | null = null;
  let target: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--remove') {
      remove = true;
    } else if (a === '--agent') {
      picked = (argv[++i] ?? '').split(',').map((x) => x.trim()).filter((x) => x !== '');
      const bad = picked.find((x) => !(AGENT_IDS as readonly string[]).includes(x));
      if (picked.length === 0 || bad !== undefined) {
        fail(`--agent takes one or more of: ${AGENT_IDS.join(', ')} (separated by commas).`);
      }
    } else if (a.startsWith('-')) {
      fail(`unknown option ${a}`);
    } else if (target === undefined) {
      target = a;
    } else {
      fail('init takes one folder.');
    }
  }
  const root = folder(target);

  if (remove) {
    const r = await uninstall(root);
    if (r.agents.length === 0) {
      process.stdout.write(`No coding agent was connected to CodeCrane in ${root}\n`);
    } else {
      process.stdout.write(`Disconnected from CodeCrane in ${root}\n`);
      for (const c of r.agents) process.stdout.write(`  ${c.label}: ${c.config}\n`);
    }
    return;
  }

  let agents = picked as (typeof AGENT_IDS)[number][] | null;
  if (agents === null) {
    agents = detectAgents();
    // Nothing found: connect Claude Code, which is what CodeCrane grew up with.
    if (agents.length === 0) agents = ['claude'];
  }
  const script = hookScript();
  const r = await install(
    root,
    {
      node: process.execPath,
      script: existsSync(script) ? script : null,
      // From source there is no built hook script, so the hooks call this file instead.
      fallback: `"${process.execPath}" "${ENTRY}" hook`,
    },
    agents,
  );
  process.stdout.write(`Connected to CodeCrane in ${root}\n`);
  for (const c of r.agents) process.stdout.write(`  ${c.label}: ${c.config}\n`);
  if (r.hook !== null) process.stdout.write(`  hook script: ${r.hook}\n`);
  if (picked === null) {
    process.stdout.write('These are the agents found on this machine. Choose others with --agent.\n');
  }
  process.stdout.write(
    '\nWhile one of them works in this project, the building shows it,\n' +
      'and failing tests show up as cracks where the agent reports test output.\n',
  );
  for (const c of r.agents) {
    if (c.after !== undefined) process.stdout.write(`\n${c.label}: ${c.after}\n`);
  }
  if (r.skill !== null) {
    process.stdout.write('\nIn Claude Code, run /codecrane-blueprint to let the agent pick the building type.\n');
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes('-h') || argv.includes('--help')) {
    process.stdout.write(USAGE);
    return;
  }
  if (argv.includes('-v') || argv.includes('--version')) {
    process.stdout.write(`${version()}\n`);
    return;
  }
  if (argv[0] === 'hook') {
    const { runHook } = await import('./hook.ts');
    await runHook();
    return;
  }
  if (argv[0] === 'init') return init(argv.slice(1));
  if (argv[0] === 'stop') return stop(argv.slice(1));
  await watch(argv);
}

main().catch((err: unknown) => {
  process.stderr.write(`codecrane: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { reduceHook } from './hook.ts';
import { HOOK_PATH, SETTINGS_PATH, SKILL_DIR, addHooks, install, isConnected, removeHooks, uninstall } from './init.ts';
import { RUN_PATH, clearRun, isAlive, parseRun, readRun, writeRun } from './run.ts';
import { AGENT_STALE_MS, STATE_IGNORE, agentActive, parseStatus, readStatus, updateStatus } from './status.ts';
import { isTestCommand, parseFailures } from './tests.ts';

describe('isTestCommand', () => {
  test('recognizes common test runs', () => {
    for (const c of [
      'npm test',
      'npm run test:unit -- --watch=false',
      'pnpm vitest run',
      'npx jest src/a.test.ts',
      'go test ./...',
      'cargo test --all',
      'pytest -q',
      'python -m unittest discover',
      'node --test "src/**/*.test.ts"',
      'bundle exec rspec',
      'make test',
      'dotnet test',
    ]) {
      assert.equal(isTestCommand(c), true, c);
    }
  });
  test('leaves other commands alone', () => {
    for (const c of ['git status', 'npm run build', 'ls -la', 'cat latest.log', 'npm install']) {
      assert.equal(isTestCommand(c), false, c);
    }
  });
});

describe('parseFailures', () => {
  const cases: [string, string, number | null][] = [
    ['jest failing', 'Tests:       2 failed, 5 passed, 7 total\nTime: 1.2 s', 2],
    ['jest passing', 'Test Suites: 3 passed, 3 total\nTests:       7 passed, 7 total', 0],
    ['vitest failing', ' Test Files  1 failed | 2 passed (3)\n      Tests  3 failed | 9 passed (12)', 3],
    ['vitest passing', ' Test Files  3 passed (3)\n      Tests  12 passed (12)', 0],
    ['pytest failing', '=========== 2 failed, 5 passed in 0.12s ===========', 2],
    ['pytest errors', '===== 1 failed, 3 passed, 2 errors in 1.50s =====', 3],
    ['pytest passing', '============ 5 passed in 0.03s ============', 0],
    ['pytest quiet', '.....\n5 passed in 0.03s', 0],
    ['go failing', '--- FAIL: TestA (0.00s)\n    a_test.go:9: bad\n--- FAIL: TestB (0.00s)\nFAIL\nFAIL\tpkg/a\t0.3s', 2],
    ['go build failure', 'FAIL\tpkg/a [build failed]', 1],
    ['go passing', 'ok  \tpkg/a\t0.312s\nok  \tpkg/b\t(cached)', 0],
    ['cargo across targets', 'test result: FAILED. 3 passed; 2 failed; 0 ignored\n\ntest result: FAILED. 1 passed; 1 failed; 0 ignored', 3],
    ['cargo passing', 'test result: ok. 8 passed; 0 failed; 0 ignored; 0 measured', 0],
    ['node tap', '# tests 22\n# pass 21\n# fail 1\n# cancelled 0', 1],
    ['node spec', 'ℹ tests 22\nℹ pass 22\nℹ fail 0', 0],
    ['mocha failing', '  5 passing (30ms)\n  2 failing\n', 2],
    ['mocha passing', '  5 passing (30ms)\n', 0],
    ['rspec', 'Finished in 0.2 seconds\n7 examples, 2 failures', 2],
    ['phpunit', 'FAILURES!\nTests: 7, Assertions: 10, Failures: 2.', 2],
    ['maven takes the total', 'Tests run: 3, Failures: 1, Errors: 0, Skipped: 0\nTests run: 9, Failures: 1, Errors: 1, Skipped: 0', 2],
    ['dotnet', 'Failed!  - Failed:     2, Passed:     5, Skipped:     0, Total:     7', 2],
    ['unittest failing', 'Ran 7 tests in 0.004s\n\nFAILED (failures=2, errors=1)', 3],
    ['unittest passing', 'Ran 7 tests in 0.004s\n\nOK', 0],
    ['deno', 'FAILED | 3 passed | 2 failed (120ms)', 2],
    ['playwright', '  2 failed\n  5 passed (4.1s)', 2],
    ['bun', ' 5 pass\n 2 fail\n 12 expect() calls', 2],
    ['colored output', '\x1b[1mTests:\x1b[22m       \x1b[31m2 failed\x1b[39m, 5 passed, 7 total', 2],
    ['no summary', 'Compiling...\nDone in 2s', null],
    ['empty', '', null],
  ];
  for (const [name, output, expected] of cases) {
    test(name, () => assert.equal(parseFailures(output), expected));
  }
});

describe('reduceHook', () => {
  const NOW = 1_000_000;
  const bash = (command: string, extra: object) => ({
    tool_name: 'Bash',
    tool_input: { command },
    ...extra,
  });

  test('a prompt marks the agent as working; stopping clears it', () => {
    assert.deepEqual(reduceHook({ hook_event_name: 'UserPromptSubmit', prompt: 'hi' }, NOW), {
      agentAt: NOW,
    });
    assert.deepEqual(reduceHook({ hook_event_name: 'Stop' }, NOW), { agentAt: null });
    assert.deepEqual(reduceHook({ hook_event_name: 'SessionEnd' }, NOW), { agentAt: null });
  });

  test('an edit is a sign of life and says nothing about tests', () => {
    assert.deepEqual(
      reduceHook({ hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: {} }, NOW),
      { agentAt: NOW },
    );
  });

  test('a passing test run clears the failing count', () => {
    const e = bash('npm test', {
      hook_event_name: 'PostToolUse',
      tool_response: { stdout: 'Tests:       7 passed, 7 total', stderr: '', interrupted: false },
    });
    assert.deepEqual(reduceHook(e, NOW), { agentAt: NOW, failingTests: 0 });
  });

  test('a failing test run reports how many failed', () => {
    const e = bash('npm test', {
      hook_event_name: 'PostToolUseFailure',
      error: 'Exit code 1\nTests:       2 failed, 5 passed, 7 total',
    });
    assert.deepEqual(reduceHook(e, NOW), { agentAt: NOW, failingTests: 2 });
  });

  test('a test run that fails without a summary counts as one failure', () => {
    const e = bash('cargo test', {
      hook_event_name: 'PostToolUseFailure',
      error: 'Exit code 101\nerror: could not compile `app`',
    });
    assert.deepEqual(reduceHook(e, NOW), { agentAt: NOW, failingTests: 1 });
  });

  test('test-like output from a command that is not a test run is ignored', () => {
    const e = bash('cat ci.log', {
      hook_event_name: 'PostToolUse',
      tool_response: { stdout: 'Tests:       2 failed, 5 passed, 7 total', stderr: '' },
    });
    assert.deepEqual(reduceHook(e, NOW), { agentAt: NOW });
  });

  test('a test run with unreadable output leaves the count alone', () => {
    const e = bash('npm test', {
      hook_event_name: 'PostToolUse',
      tool_response: { stdout: 'watching for changes...', stderr: '' },
    });
    assert.deepEqual(reduceHook(e, NOW), { agentAt: NOW });
  });

  test('an interrupted test run leaves the count alone', () => {
    const e = bash('npm test', {
      hook_event_name: 'PostToolUseFailure',
      error: 'interrupted',
      is_interrupt: true,
    });
    assert.deepEqual(reduceHook(e, NOW), { agentAt: NOW });
  });

  test('unknown events and junk are ignored', () => {
    assert.equal(reduceHook({ hook_event_name: 'PreToolUse' }, NOW), null);
    assert.equal(reduceHook(null, NOW), null);
    assert.equal(reduceHook('text', NOW), null);
  });
});

describe('status', () => {
  test('parses, and falls back to empty on junk', () => {
    assert.deepEqual(parseStatus('{"failingTests":3,"agentAt":5}'), { failingTests: 3, agentAt: 5 });
    for (const bad of ['', 'x', 'null', '{"failingTests":-2}', '{"failingTests":"3","agentAt":"x"}']) {
      assert.deepEqual(parseStatus(bad), { failingTests: 0, agentAt: null }, bad);
    }
  });

  test('an agent goes quiet after the stale window', () => {
    const s = { failingTests: 0, agentAt: 1000 };
    assert.equal(agentActive(s, 1000 + AGENT_STALE_MS - 1), true);
    assert.equal(agentActive(s, 1000 + AGENT_STALE_MS), false);
    assert.equal(agentActive({ failingTests: 0, agentAt: null }, 1000), false);
  });
});

describe('hooks in settings', () => {
  const CMD = '"/usr/bin/node" "/x/cli.ts" hook';
  const theirs = { type: 'command', command: 'echo theirs' };

  test('adds a handler for every event we use', () => {
    const out = addHooks({}, CMD) as { hooks: Record<string, { matcher?: string; hooks: { command: string; async: boolean }[] }[]> };
    assert.deepEqual(Object.keys(out.hooks).sort(), [
      'PostToolUse',
      'PostToolUseFailure',
      'SessionEnd',
      'Stop',
      'UserPromptSubmit',
    ]);
    assert.equal(out.hooks.PostToolUse[0].matcher, 'Bash|Write|Edit|MultiEdit|NotebookEdit');
    assert.equal(out.hooks.Stop[0].matcher, undefined);
    assert.equal(out.hooks.Stop[0].hooks[0].command, CMD);
    assert.equal(out.hooks.Stop[0].hooks[0].async, true);
  });

  test('installing twice does not duplicate', () => {
    const once = addHooks({}, CMD);
    assert.deepEqual(addHooks(once, CMD), once);
  });

  test('keeps other settings and other hooks, and removal restores them exactly', () => {
    const original = {
      permissions: { allow: ['Bash(npm test)'] },
      hooks: {
        Stop: [{ hooks: [theirs] }],
        PreToolUse: [{ matcher: 'Bash', hooks: [theirs] }],
      },
    };
    const installed = addHooks(original, CMD) as typeof original & { hooks: Record<string, unknown[]> };
    assert.deepEqual(installed.permissions, original.permissions);
    assert.equal(installed.hooks.Stop.length, 2);
    assert.deepEqual(installed.hooks.PreToolUse, original.hooks.PreToolUse);
    assert.deepEqual(removeHooks(installed), original);
  });

  test('removal from settings that only had ours leaves no hooks key', () => {
    assert.deepEqual(removeHooks(addHooks({ model: 'x' }, CMD)), { model: 'x' });
  });
});

describe('install and uninstall on disk', () => {
  let root = '';
  let script = '';
  before(async () => {
    root = await mkdtemp(join(tmpdir(), 'codecrane-init-'));
    script = join(root, 'built-hook.mjs');
    await writeFile(script, '// hook\n');
  });
  after(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const fromPackage = () => ({ node: '/usr/bin/node', script, fallback: 'unused' });

  test('install copies the hook script into the project and points the hooks at it', async () => {
    assert.equal(await isConnected(root), false);
    const r = await install(root, fromPackage());
    assert.equal(r.hook, join(root, HOOK_PATH));
    assert.equal(await readFile(join(root, HOOK_PATH), 'utf8'), '// hook\n');
    const settings = JSON.parse(await readFile(join(root, SETTINGS_PATH), 'utf8'));
    // The command uses forward slashes everywhere, so it survives any shell on Windows too.
    assert.equal(
      settings.hooks.UserPromptSubmit[0].hooks[0].command,
      `"/usr/bin/node" "${join(root, HOOK_PATH).replaceAll('\\', '/')}"`,
    );
    const skill = await readFile(join(root, SKILL_DIR, 'SKILL.md'), 'utf8');
    assert.ok(skill.startsWith('---\nname: codecrane-blueprint\n'));
    assert.equal(await isConnected(root), true);
  });

  test('uninstall takes the hooks, the script and the skill back out', async () => {
    await uninstall(root);
    assert.deepEqual(JSON.parse(await readFile(join(root, SETTINGS_PATH), 'utf8')), {});
    await assert.rejects(readFile(join(root, SKILL_DIR, 'SKILL.md')));
    await assert.rejects(readFile(join(root, HOOK_PATH)));
    await assert.rejects(readdir(join(root, '.claude', 'hooks')), 'the empty hooks folder goes too');
    await assert.rejects(readdir(join(root, '.claude', 'skills')), 'the empty skills folder goes too');
    assert.equal(await isConnected(root), false);
  });

  test('uninstall leaves folders that hold something of the user\'s', async () => {
    await install(root, fromPackage());
    await mkdir(join(root, '.claude', 'skills', 'mine'), { recursive: true });
    await writeFile(join(root, '.claude', 'hooks', 'mine.sh'), '#!/bin/sh\n');
    await uninstall(root);
    assert.deepEqual(await readdir(join(root, '.claude', 'hooks')), ['mine.sh']);
    assert.deepEqual(await readdir(join(root, '.claude', 'skills')), ['mine']);
    await rm(join(root, '.claude'), { recursive: true, force: true });
  });

  test('from source, with no built script, the hooks call the package itself', async () => {
    const r = await install(root, { node: '/usr/bin/node', script: null, fallback: 'node cli hook' });
    assert.equal(r.hook, null);
    const settings = JSON.parse(await readFile(join(root, SETTINGS_PATH), 'utf8'));
    assert.equal(settings.hooks.Stop[0].hooks[0].command, 'node cli hook');
    await uninstall(root);
  });

  test('install refuses to overwrite settings it cannot parse', async () => {
    await writeFile(join(root, SETTINGS_PATH), '{ not json');
    await assert.rejects(install(root, fromPackage()), /not valid JSON/);
    assert.equal(await readFile(join(root, SETTINGS_PATH), 'utf8'), '{ not json');
    assert.equal(await isConnected(root), false);
  });

  test('status updates merge and survive a reread', async () => {
    await updateStatus(root, { failingTests: 2 });
    await updateStatus(root, { agentAt: 42 });
    assert.deepEqual(await readStatus(root), { failingTests: 2, agentAt: 42 });
    assert.equal(await readFile(join(root, '.codecrane/.gitignore'), 'utf8'), STATE_IGNORE);
    assert.ok(STATE_IGNORE.includes('status.json') && STATE_IGNORE.includes('run.json'));
  });

  test('a run note is read back while its process lives', async () => {
    assert.equal(await readRun(root), null);
    await writeRun(root, { pid: process.pid, port: 4747, url: 'http://localhost:4747' });
    assert.deepEqual(await readRun(root), { pid: process.pid, port: 4747, url: 'http://localhost:4747' });
    await clearRun(root);
    assert.equal(await readRun(root), null);
  });

  test('a run note left by a dead process is ignored and cleaned up', async () => {
    // A pid far beyond anything the system hands out.
    await writeRun(root, { pid: 2_000_000_000, port: 4747, url: 'http://localhost:4747' });
    assert.equal(isAlive(2_000_000_000), false);
    assert.equal(await readRun(root), null);
    await assert.rejects(readFile(join(root, RUN_PATH)));
  });

  test('a malformed run note counts as not running', () => {
    for (const bad of ['', 'x', 'null', '{}', '{"pid":"1","port":1,"url":"u"}', '{"pid":1,"port":1}']) {
      assert.equal(parseRun(bad), null, bad);
    }
  });
});

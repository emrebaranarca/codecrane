import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { projectRoot, readEvent, reduceHook } from './hook.ts';
import { parseBlueprint, readBlueprint, writeBlueprint } from './blueprint.ts';
import {
  AGENTS,
  AGENTS_MD,
  HOOK_PATH,
  NOTE,
  SKILL_DIR,
  addAntigravityHooks,
  addHooks,
  addNote,
  connectedAgents,
  detectAgents,
  install,
  removeAntigravityHooks,
  removeHooks,
  removeNote,
  uninstall,
} from './init.ts';
import { failuresFrom, findProject, runTests, winQuote } from './testrun.ts';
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

describe('other agents speak to the same hook', () => {
  const NOW = 1_000_000;

  // Codex uses Claude Code's names, but reports a failed command through
  // PostToolUse as well, and does not document the shape of the output.
  test('Codex: a failing test run, output as a bare string', () => {
    const e = {
      hook_event_name: 'PostToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'npm test' },
      tool_response: 'Tests:       2 failed, 5 passed, 7 total\n',
    };
    assert.deepEqual(reduceHook(e, NOW), { agentAt: NOW, failingTests: 2 });
  });

  test('Codex: output nested somewhere inside an object is still found', () => {
    const e = {
      hook_event_name: 'PostToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'cargo test' },
      tool_response: { output: { text: 'test result: FAILED. 3 passed; 1 failed; 0 ignored' }, metadata: { exit_code: 101 } },
    };
    assert.deepEqual(reduceHook(e, NOW), { agentAt: NOW, failingTests: 1 });
  });

  test('Codex: a non-zero exit with no readable summary counts as one failure', () => {
    const e = {
      hook_event_name: 'PostToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'npm test' },
      tool_response: { output: 'sh: jest: command not found', exit_code: 127 },
    };
    assert.deepEqual(reduceHook(e, NOW), { agentAt: NOW, failingTests: 1 });
  });

  test('Codex: a clean exit with no readable summary leaves the count alone', () => {
    const e = {
      hook_event_name: 'PostToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'npm test' },
      tool_response: { output: 'done', exit_code: 0 },
    };
    assert.deepEqual(reduceHook(e, NOW), { agentAt: NOW });
  });

  // These are trimmed copies of what Antigravity 1.5 actually sent.
  const antigravity = (fields: object) => ({
    conversationId: 'a54a3dc6',
    cwd: '/work/proj',
    workspacePaths: ['/work/proj'],
    modelName: 'm',
    ...fields,
  });

  test('Antigravity: an invocation means the agent is at work', () => {
    const e = antigravity({ hookEventName: 'PreInvocation', invocationNum: 0, initialNumSteps: 0 });
    assert.deepEqual(reduceHook(e, NOW), { agentAt: NOW });
  });

  test('Antigravity: a test run says nothing about tests, because no output is passed', () => {
    const e = antigravity({
      hookEventName: 'PostToolUse',
      stepIdx: 3,
      error: '',
      toolCall: { id: 'call_1', name: 'run_command', args: { CommandLine: 'node --test math.test.js', WaitMsBeforeAsync: 5000 } },
    });
    assert.deepEqual(reduceHook(e, NOW), { agentAt: NOW });
  });

  test('Antigravity: stopping clears the agent, unless it is about to continue', () => {
    const stop = { hookEventName: 'Stop', terminationReason: 'NO_TOOL_CALL', executionNum: 0, error: '' };
    assert.deepEqual(reduceHook(antigravity({ ...stop, fullyIdle: true, continuationActive: false }), NOW), {
      agentAt: null,
    });
    assert.deepEqual(reduceHook(antigravity({ ...stop, fullyIdle: false, continuationActive: true }), NOW), {
      agentAt: NOW,
    });
  });

  test('events we do not listen for are ignored in every dialect', () => {
    assert.equal(readEvent({ hook_event_name: 'PreCompact' }), null);
    assert.equal(readEvent({ hookEventName: 'SessionStart' }), null);
    assert.equal(readEvent({ something: 'else' }), null);
  });

  test('the project is found from the hook script, then from what the agent says', () => {
    const script = join('/work', 'proj', '.codecrane', 'hook.mjs');
    assert.equal(projectRoot({ cwd: '/elsewhere' }, {}, script), join('/work', 'proj'));
    assert.equal(projectRoot({ cwd: '/elsewhere' }, { CLAUDE_PROJECT_DIR: '/claude' }, null), '/claude');
    assert.equal(projectRoot({ cwd: '/sub/dir', workspacePaths: ['/work/proj'] }, {}, null), '/work/proj');
    assert.equal(projectRoot({ cwd: '/work/proj' }, {}, null), '/work/proj');
    // A script that is not where init puts it tells us nothing.
    assert.equal(projectRoot({ cwd: '/work/proj' }, {}, '/pkg/lib/hook.mjs'), '/work/proj');
    assert.equal(projectRoot(null, {}, null), '');
  });
});

describe('hooks in an agent\'s settings', () => {
  const CMD = '"/usr/bin/node" "/x/hook.mjs"';
  const theirs = { type: 'command', command: 'echo theirs' };
  const agent = (id: string) => AGENTS.find((a) => a.id === id)!;
  type Hooks = { hooks: Record<string, { matcher?: string; hooks: { command: string; timeout?: number; async?: boolean }[] }[]> };

  test('Claude Code: a handler for every event, run in the background', () => {
    const out = agent('claude').add({}, CMD) as Hooks;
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

  test('Codex: no failure event, since PostToolUse covers it', () => {
    const out = agent('codex').add({}, CMD) as Hooks;
    assert.deepEqual(Object.keys(out.hooks).sort(), ['PostToolUse', 'SessionEnd', 'Stop', 'UserPromptSubmit']);
    assert.equal(out.hooks.SessionEnd[0].hooks[0].timeout, 3);
    assert.equal(out.hooks.PostToolUse[0].matcher, undefined);
    assert.equal(out.hooks.PostToolUse[0].hooks[0].command, CMD);
    assert.equal(out.hooks.PostToolUse[0].hooks[0].async, undefined);
  });

  test('Antigravity: one named entry with the two events that matter', () => {
    assert.deepEqual(addAntigravityHooks({}, CMD), {
      codecrane: {
        PreInvocation: [{ type: 'command', command: CMD, timeout: 10 }],
        Stop: [{ type: 'command', command: CMD, timeout: 10 }],
      },
    });
  });

  test('Antigravity: other named hooks are kept, and removal takes only ours', () => {
    const original = { 'my-linter': { PostToolUse: [{ matcher: 'run_command', hooks: [theirs] }] } };
    const installed = addAntigravityHooks(original, CMD);
    assert.deepEqual(Object.keys(installed).sort(), ['codecrane', 'my-linter']);
    assert.deepEqual(removeAntigravityHooks(installed), original);
  });

  test('installing twice does not duplicate', () => {
    for (const a of AGENTS) {
      const once = a.add({}, CMD);
      assert.deepEqual(a.add(once, CMD), once, a.id);
    }
  });

  test('keeps other settings and other hooks, and removal restores them exactly', () => {
    const original = {
      permissions: { allow: ['Bash(npm test)'] },
      hooks: {
        Stop: [{ hooks: [theirs] }],
        PreToolUse: [{ matcher: 'Bash', hooks: [theirs] }],
      },
    };
    for (const id of ['claude', 'codex']) {
      const installed = agent(id).add(original, CMD) as typeof original & { hooks: Record<string, unknown[]> };
      assert.deepEqual(installed.permissions, original.permissions);
      assert.equal(installed.hooks.Stop.length, 2);
      assert.deepEqual(installed.hooks.PreToolUse, original.hooks.PreToolUse);
      assert.deepEqual(agent(id).remove(installed), original, id);
    }
  });

  test('removal from settings that only had ours leaves no hooks key', () => {
    assert.deepEqual(removeHooks(addHooks({ model: 'x' }, CMD, [['Stop', null]])), { model: 'x' });
  });

  test('agents are found by their folders in the home directory', () => {
    const have = (...dirs: string[]) => (path: string) => dirs.some((d) => path === join('/home/u', d));
    assert.deepEqual(detectAgents('/home/u', have('.claude', '.codex')), ['claude', 'codex']);
    assert.deepEqual(detectAgents('/home/u', have('.gemini/antigravity-cli')), ['antigravity']);
    assert.deepEqual(detectAgents('/home/u', have('.gemini')), [], 'Gemini alone is not Antigravity');
    assert.deepEqual(detectAgents('/home/u', () => false), []);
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
  const ALL = ['claude', 'codex', 'antigravity'] as const;
  const read = async (path: string) => JSON.parse(await readFile(join(root, path), 'utf8'));
  const slashes = (path: string) => path.replaceAll('\\', '/');

  test('install copies one hook script and points every chosen agent at it', async () => {
    assert.deepEqual(await connectedAgents(root), []);
    const r = await install(root, fromPackage(), ALL);
    assert.equal(r.hook, join(root, HOOK_PATH));
    assert.equal(await readFile(join(root, HOOK_PATH), 'utf8'), '// hook\n');
    // The command uses forward slashes everywhere, so it survives any shell on Windows too.
    const command = `"/usr/bin/node" "${slashes(join(root, HOOK_PATH))}"`;
    assert.equal((await read('.claude/settings.local.json')).hooks.UserPromptSubmit[0].hooks[0].command, command);
    assert.equal((await read('.codex/hooks.json')).hooks.Stop[0].hooks[0].command, command);
    assert.equal((await read('.agents/hooks.json')).codecrane.Stop[0].command, command);
    assert.deepEqual(r.agents.map((a) => a.agent), [...ALL]);
    const skill = await readFile(join(root, SKILL_DIR, 'SKILL.md'), 'utf8');
    assert.ok(skill.startsWith('---\nname: codecrane-blueprint\n'));
    assert.deepEqual(await connectedAgents(root), [...ALL]);
  });

  test('the hook script is kept out of git along with the other runtime files', async () => {
    assert.equal(await readFile(join(root, '.codecrane/.gitignore'), 'utf8'), STATE_IGNORE);
    assert.ok(STATE_IGNORE.includes('hook.mjs'));
  });

  test('uninstall disconnects every agent and removes what install made', async () => {
    const r = await uninstall(root);
    assert.deepEqual(r.agents.map((a) => a.agent), [...ALL]);
    for (const gone of ['.claude', '.codex', '.agents', HOOK_PATH]) {
      await assert.rejects(readFile(join(root, gone)), gone);
      await assert.rejects(readdir(join(root, gone)), gone);
    }
    assert.deepEqual(await connectedAgents(root), []);
    assert.deepEqual((await uninstall(root)).agents, [], 'a second removal finds nothing');
  });

  test('only the chosen agents are connected, and only Claude Code gets the skill', async () => {
    const r = await install(root, fromPackage(), ['codex']);
    assert.deepEqual(await connectedAgents(root), ['codex']);
    assert.equal(r.skill, null);
    await assert.rejects(readdir(join(root, '.claude')));
    await assert.rejects(readdir(join(root, '.agents')));
    await uninstall(root);
  });

  test('uninstall leaves files and folders that hold something of the user\'s', async () => {
    await mkdir(join(root, '.codex'), { recursive: true });
    await writeFile(join(root, '.codex/hooks.json'), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'mine' }] }] } }));
    await mkdir(join(root, '.claude', 'skills', 'mine'), { recursive: true });
    await install(root, fromPackage(), ALL);
    await uninstall(root);
    assert.deepEqual(await read('.codex/hooks.json'), { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'mine' }] }] } });
    assert.deepEqual(await readdir(join(root, '.claude', 'skills')), ['mine']);
    await rm(join(root, '.claude'), { recursive: true, force: true });
    await rm(join(root, '.codex'), { recursive: true, force: true });
  });

  test('from source, with no built script, the hooks call the package itself', async () => {
    const r = await install(root, { node: '/usr/bin/node', script: null, fallback: 'node cli hook' }, ['claude']);
    assert.equal(r.hook, null);
    assert.equal((await read('.claude/settings.local.json')).hooks.Stop[0].hooks[0].command, 'node cli hook');
    await uninstall(root);
  });

  test('a settings file that cannot be parsed stops install before anything is written', async () => {
    await mkdir(join(root, '.codex'), { recursive: true });
    await writeFile(join(root, '.codex/hooks.json'), '{ not json');
    await assert.rejects(install(root, fromPackage(), ALL), /not valid JSON/);
    assert.equal(await readFile(join(root, '.codex/hooks.json'), 'utf8'), '{ not json');
    await assert.rejects(readdir(join(root, '.claude')), 'Claude Code was not half-connected');
    await assert.rejects(readFile(join(root, HOOK_PATH)), 'no hook script was left behind');
    await rm(join(root, '.codex'), { recursive: true, force: true });
  });

  test('status updates merge and survive a reread', async () => {
    await updateStatus(root, { failingTests: 2 });
    await updateStatus(root, { agentAt: 42 });
    assert.deepEqual(await readStatus(root), { failingTests: 2, agentAt: 42 });
    assert.equal(await readFile(join(root, '.codecrane/.gitignore'), 'utf8'), STATE_IGNORE);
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

describe('the note for agents', () => {
  test('goes into an empty file as the whole file', () => {
    assert.equal(addNote(''), NOTE);
    assert.equal(addNote('  \n'), NOTE);
  });

  test('is appended to what is already there, once', () => {
    const mine = '# My project\n\nUse tabs.\n';
    const once = addNote(mine);
    assert.ok(once.startsWith('# My project\n\nUse tabs.\n\n<!-- codecrane:start -->'));
    assert.equal(addNote(once), once);
    assert.equal(removeNote(once), mine);
  });

  test('comes out cleanly from the middle of a file', () => {
    const text = `# Top\n\n${NOTE}\n## After\n`;
    assert.equal(removeNote(text), '# Top\n\n## After\n');
    assert.equal(removeNote('no note here\n'), 'no note here\n');
  });

  test('names the two commands and all four building types', () => {
    assert.ok(NOTE.includes('npx codecrane test -- '));
    assert.ok(NOTE.includes('npx codecrane blueprint <type> --reason'));
    for (const type of ['`tower`', '`cabin`', '`factory`', '`prefab`']) assert.ok(NOTE.includes(type), type);
  });
});

describe('the note on disk', () => {
  let root = '';
  before(async () => {
    root = await mkdtemp(join(tmpdir(), 'codecrane-note-'));
  });
  after(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const source = { node: '/usr/bin/node', script: null, fallback: 'node cli hook' };
  const notePath = () => join(root, AGENTS_MD);

  test('connecting only Claude Code writes no note: it has the skill', async () => {
    const r = await install(root, source, ['claude']);
    assert.equal(r.note, null);
    await assert.rejects(readFile(notePath()));
    await uninstall(root);
  });

  test('connecting another agent creates the file, and removal deletes a file that was only ours', async () => {
    const r = await install(root, source, ['antigravity']);
    assert.equal(r.note, notePath());
    assert.equal(await readFile(notePath(), 'utf8'), NOTE);
    assert.equal((await uninstall(root)).note, notePath());
    await assert.rejects(readFile(notePath()));
  });

  test('an existing file keeps its own text through install and removal', async () => {
    const mine = '# Rules\n\nBe kind.\n';
    await writeFile(notePath(), mine);
    await install(root, source, ['codex']);
    assert.ok((await readFile(notePath(), 'utf8')).startsWith(mine));
    await uninstall(root);
    assert.equal(await readFile(notePath(), 'utf8'), mine);
    assert.equal((await uninstall(root)).note, null, 'nothing left to remove');
    await rm(notePath());
  });

  test('the note can be declined', async () => {
    const r = await install(root, source, ['codex'], { note: false });
    assert.equal(r.note, null);
    await assert.rejects(readFile(notePath()));
    await uninstall(root);
  });
});

describe('codecrane test', () => {
  test('counts from the summary when there is one, and from the exit code when there is not', () => {
    assert.equal(failuresFrom('# pass 5\n# fail 2\n', 1), 2);
    assert.equal(failuresFrom('# pass 7\n# fail 0\n', 0), 0);
    assert.equal(failuresFrom('nothing recognizable', 0), 0);
    assert.equal(failuresFrom('nothing recognizable', 3), 1);
    assert.equal(failuresFrom('# fail 0\n', 1), 1, 'a failed run failed something');
    assert.equal(failuresFrom('', null), 1, 'killed by a signal');
  });

  test('arguments are quoted for the Windows shell only when they need it', () => {
    assert.equal(winQuote('npm'), 'npm');
    assert.equal(winQuote('--reporter=dot'), '--reporter=dot');
    assert.equal(winQuote('C:\\tools\\node.exe'), 'C:\\tools\\node.exe');
    assert.equal(winQuote('C:\\Program Files\\nodejs\\node.exe'), '"C:\\Program Files\\nodejs\\node.exe"');
    assert.equal(winQuote('say "hi"'), '"say \\"hi\\""');
    assert.equal(winQuote(''), '""');
  });

  test('finds the project above the folder a command runs in', () => {
    const has = (...paths: string[]) => (p: string) => paths.includes(p);
    const deep = join('/w', 'proj', 'packages', 'a');
    assert.equal(findProject(deep, has(join('/w', 'proj', '.codecrane'))), join('/w', 'proj'));
    assert.equal(findProject(deep, has(join('/w', 'proj', '.git'))), join('/w', 'proj'));
    // A folder CodeCrane already knows wins over a nearer git repository.
    assert.equal(
      findProject(deep, has(join('/w', 'proj', '.codecrane'), join('/w', 'proj', 'packages', 'a', '.git'))),
      join('/w', 'proj'),
    );
    assert.equal(findProject(deep, () => false), deep);
  });

  describe('running a real command', () => {
    let root = '';
    before(async () => {
      root = await mkdtemp(join(tmpdir(), 'codecrane-run-'));
    });
    after(async () => {
      await rm(root, { recursive: true, force: true });
    });
    // The script goes in a file so the command line holds nothing a shell could misread.
    const node = async (name: string, script: string): Promise<string[]> => {
      await writeFile(join(root, name), script);
      return [process.execPath, join(root, name)];
    };

    test('a failing run passes its exit code through and records the failures', async () => {
      const cmd = await node('fail.js', "console.log('# pass 3'); console.log('# fail 2'); process.exit(1)");
      assert.equal(await runTests(cmd, root, root), 1);
      assert.equal((await readStatus(root)).failingTests, 2);
    });

    test('a passing run clears them', async () => {
      const cmd = await node('pass.js', "console.log('# pass 5'); console.log('# fail 0')");
      assert.equal(await runTests(cmd, root, root), 0);
      assert.equal((await readStatus(root)).failingTests, 0);
    });

    test('a summary printed to stderr counts too', async () => {
      const cmd = await node('err.js', "console.error('Tests:       4 failed, 1 passed, 5 total'); process.exit(1)");
      await runTests(cmd, root, root);
      assert.equal((await readStatus(root)).failingTests, 4);
    });

    // On Windows the shell starts and reports the missing command itself, so this
    // cannot be told apart from a command that ran and failed.
    test('a command that cannot start leaves the count alone', { skip: process.platform === 'win32' }, async () => {
      const code = await runTests(['codecrane-no-such-command-xyz'], root, root);
      assert.notEqual(code, 0);
      assert.equal((await readStatus(root)).failingTests, 4);
    });

    test('it does not mark an agent as working: a person may be running the tests', async () => {
      assert.equal((await readStatus(root)).agentAt, null);
    });
  });
});

describe('choosing the building', () => {
  let root = '';
  before(async () => {
    root = await mkdtemp(join(tmpdir(), 'codecrane-bp-'));
  });
  after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('a written blueprint reads back, with and without a reason', async () => {
    await writeBlueprint(root, { archetype: 'factory', reason: 'It processes orders.' });
    assert.deepEqual(await readBlueprint(root), { archetype: 'factory', reason: 'It processes orders.' });
    await writeBlueprint(root, { archetype: 'cabin' });
    assert.deepEqual(await readBlueprint(root), { archetype: 'cabin' });
    assert.deepEqual(parseBlueprint(await readFile(join(root, '.codecrane/blueprint.json'), 'utf8')), {
      archetype: 'cabin',
    });
  });

  test('the blueprint is not among the files kept out of git', async () => {
    const ignore = await readFile(join(root, '.codecrane/.gitignore'), 'utf8');
    assert.ok(!ignore.includes('blueprint'));
  });
});

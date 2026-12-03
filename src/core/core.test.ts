import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { guessArchetype, parseBlueprint, readBlueprint } from './blueprint.ts';
import { isCounted, listFiles } from './files.ts';
import { countLines } from './lines.ts';
import { type FileStat, groupModules } from './modules.ts';
import { strHash } from '../engine/hash.ts';
import { Scanner, projectIdentity } from './scan.ts';
import { isNoise } from './watch.ts';

const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);

describe('countLines', () => {
  test('counts lines with content and skips blank ones', () => {
    assert.equal(countLines(bytes('a\n\n  \nb\n')), 2);
  });
  test('counts a last line with no trailing newline', () => {
    assert.equal(countLines(bytes('a\nb')), 2);
  });
  test('treats CRLF like LF', () => {
    assert.equal(countLines(bytes('a\r\n\r\nb\r\n')), 2);
  });
  test('is zero for empty and whitespace-only content', () => {
    assert.equal(countLines(bytes('')), 0);
    assert.equal(countLines(bytes(' \t\n\n')), 0);
  });
  test('flags binary content', () => {
    assert.equal(countLines(new Uint8Array([104, 105, 0, 10])), -1);
  });
});

describe('isCounted', () => {
  test('accepts source, markup and docs', () => {
    for (const p of ['a.ts', 'src/app.py', 'docs/guide.md', 'web/site.CSS', 'infra/main.tf']) {
      assert.equal(isCounted(p), true, p);
    }
  });
  test('rejects data, lock files, generated output and dotfiles', () => {
    for (const p of [
      'package.json',
      'package-lock.json',
      'data.csv',
      'logo.png',
      'app.min.js',
      'types.d.ts',
      'api.pb.go',
      '.gitignore',
      'Makefile',
    ]) {
      assert.equal(isCounted(p), false, p);
    }
  });
  test('rejects anything inside dependency folders', () => {
    assert.equal(isCounted('node_modules/x/index.js'), false);
    assert.equal(isCounted('pkg/vendor/lib.go'), false);
    assert.equal(isCounted('.codecrane/notes.md'), false);
  });
  test('rejects tool settings kept in dot folders, at any depth', () => {
    for (const p of ['.github/workflows/ci.yml', '.claude/hooks/codecrane.mjs', 'app/.vscode/tasks.sh']) {
      assert.equal(isCounted(p), false, p);
    }
    assert.equal(isCounted('docs/.hidden.md'), true, 'a dot file inside a normal folder still counts');
  });
});

describe('groupModules', () => {
  const f = (path: string, loc: number): FileStat => ({ path, loc });

  test('top-level folders become modules, loose files take the project name', () => {
    const out = groupModules(
      [f('api/a.ts', 300), f('api/b.ts', 100), f('web/c.ts', 350), f('main.ts', 50)],
      'proj',
    );
    assert.deepEqual(out, [
      { name: 'api', files: 2, loc: 400 },
      { name: 'web', files: 1, loc: 350 },
      { name: 'proj', files: 1, loc: 50 },
    ]);
  });

  test('a dominant folder is opened into its subfolders', () => {
    const out = groupModules(
      [f('src/ui/a.ts', 500), f('src/api/b.ts', 300), f('src/main.ts', 40), f('tests/t.ts', 100)],
      'proj',
    );
    assert.deepEqual(
      out.map((m) => m.name),
      ['src/ui', 'src/api', 'tests', 'src'],
    );
  });

  test('a dominant folder with no subfolders stays whole', () => {
    const out = groupModules([f('src/a.ts', 900), f('docs/b.md', 100)], 'proj');
    assert.deepEqual(
      out.map((m) => m.name),
      ['src', 'docs'],
    );
  });

  test('an opened folder stays open until its share falls well below the threshold', () => {
    const open = new Set<string>();
    const files = (srcUi: number): FileStat[] => [
      f('src/ui/a.ts', srcUi),
      f('src/api/b.ts', 100),
      f('tests/t.ts', 400),
    ];
    // 75% in src: opens.
    assert.ok(groupModules(files(1100), 'p', open).some((m) => m.name === 'src/ui'));
    // 60%: below the opening threshold, but it was already open, so it stays.
    assert.ok(groupModules(files(500), 'p', open).some((m) => m.name === 'src/ui'));
    // 43%: closes.
    assert.ok(groupModules(files(200), 'p', open).some((m) => m.name === 'src'));
    // 60% again: stays closed, since it now has to reach the opening threshold.
    assert.ok(groupModules(files(500), 'p', open).some((m) => m.name === 'src'));
  });

  test('opening stops after three levels', () => {
    // a, a/b and a/b/c are opened; a/b/c/d is the fourth level and stays whole.
    const out = groupModules([f('a/b/c/d/e/x.ts', 100), f('a/b/c/d/y.ts', 10)], 'p');
    assert.deepEqual(out, [{ name: 'a/b/c/d', files: 2, loc: 110 }]);
  });

  test('files with no lines produce no module', () => {
    assert.deepEqual(groupModules([f('a/x.ts', 0)], 'p'), []);
  });
});

describe('blueprint', () => {
  test('accepts a known archetype and keeps the reason', () => {
    assert.deepEqual(parseBlueprint('{"archetype":"factory","reason":"queue workers"}'), {
      archetype: 'factory',
      reason: 'queue workers',
    });
  });
  test('rejects malformed input', () => {
    for (const bad of ['', 'nope', 'null', '[]', '{}', '{"archetype":"igloo"}', '{"archetype":3}']) {
      assert.equal(parseBlueprint(bad), null, bad);
    }
  });
  test('guesses by size', () => {
    const m = (files: number, loc: number) => ({
      modules: [{ name: 'x', files, loc }],
      failingTests: 0,
    });
    assert.equal(guessArchetype(m(2, 120)), 'prefab');
    assert.equal(guessArchetype(m(12, 120)), 'cabin');
    assert.equal(guessArchetype(m(30, 4999)), 'cabin');
    assert.equal(guessArchetype(m(30, 5000)), 'tower');
  });
});

describe('isNoise', () => {
  test('ignores git internals and dependencies, on either path separator', () => {
    assert.equal(isNoise('.git/index'), true);
    assert.equal(isNoise('node_modules\\x\\y.js'), true);
    assert.equal(isNoise('src/git.ts'), false);
    assert.equal(isNoise('.codecrane/blueprint.json'), false);
  });
});

describe('Scanner on a folder without git', () => {
  let root = '';
  const put = async (path: string, text: string): Promise<void> => {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), text);
  };

  before(async () => {
    // GIT_CEILING_DIRECTORIES keeps git from finding a repository above the temp folder.
    process.env.GIT_CEILING_DIRECTORIES = tmpdir();
    root = await mkdtemp(join(tmpdir(), 'codecrane-test-'));
    await put('app/main.py', 'a\nb\nc\n');
    await put('app/util.py', 'a\n\nb\n');
    await put('docs/readme.md', '# hi\n');
    await put('node_modules/dep/index.js', 'x\n'.repeat(500));
    await put('dist/bundle.js', 'x\n'.repeat(500));
    await put('data.json', '{}\n');
    await put('blob.py', 'a\u0000b\n');
  });
  after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('lists only countable files outside build and dependency folders', async () => {
    assert.deepEqual((await listFiles(root)).sort(), [
      'app/main.py',
      'app/util.py',
      'blob.py',
      'docs/readme.md',
    ]);
  });

  test('counts lines per module and skips binary content', async () => {
    const snap = await new Scanner(root).scan();
    assert.equal(snap.loc, 6);
    assert.equal(snap.files, 3);
    assert.deepEqual(snap.metrics.modules, [
      { name: 'app', files: 2, loc: 5 },
      { name: 'docs', files: 1, loc: 1 },
    ]);
  });

  test('outside git, a project is known by its folder name', async () => {
    const { basename } = await import('node:path');
    assert.equal(await projectIdentity(root), basename(root));
    const scanner = new Scanner(root);
    const seed = (await scanner.scan()).seed;
    assert.equal(seed, strHash(basename(root)));
    assert.equal((await scanner.scan()).seed, seed, 'the same on every scan');
  });

  test('a rescan picks up edits, new files and deletions', async () => {
    const scanner = new Scanner(root);
    assert.equal((await scanner.scan()).metrics.sessionLines, 0);
    await put('app/main.py', 'a\nb\nc\nd\ne\n');
    // Same size and timestamp would look unchanged; make the timestamp differ for certain.
    const later = new Date(Date.now() + 5000);
    await utimes(join(root, 'app/main.py'), later, later);
    await put('tools/run.sh', 'echo hi\n');
    await rm(join(root, 'docs/readme.md'));
    const snap = await scanner.scan();
    assert.deepEqual(snap.metrics.modules, [
      { name: 'app', files: 2, loc: 7 },
      { name: 'tools', files: 1, loc: 1 },
    ]);
    assert.equal(snap.metrics.sessionLines, 4);
    const concurrent = await Promise.all([scanner.scan(), scanner.scan()]);
    assert.deepEqual(concurrent.map((s) => s.metrics.sessionLines), [4, 4]);
    // Add and remove the same number of lines across two different files.
    await put('app/main.py', 'a\nb\nc\n');
    await put('tools/run.sh', 'echo hi\necho one\necho two\n');
    const refactor = await scanner.scan();
    assert.equal(refactor.loc, snap.loc);
    assert.equal(refactor.metrics.sessionLines, 8);
    assert.equal((await new Scanner(root).scan()).metrics.sessionLines, 0);
  });

  test('counts replacements, preserves duplicate lines and ignores a touch or reorder', async () => {
    const path = 'rewrite.ts';
    const full = join(root, path);
    await put(path, 'a\na\nb\n \n');
    const scanner = new Scanner(root);
    assert.equal((await scanner.scan()).metrics.sessionLines, 0);
    const rewrite = async (contents: string, offset: number): Promise<number | undefined> => {
      await put(path, contents);
      const stamp = new Date(Date.now() + offset);
      await utimes(full, stamp, stamp);
      return (await scanner.scan()).metrics.sessionLines;
    };
    assert.equal(await rewrite('a\nb\nb\n \n', 1000), 2, 'one removal and one addition');
    assert.equal(await rewrite('a\nb\nb\n \n', 2000), 2, 'same content after an edit');
    assert.equal(await rewrite('b\na\nb\n\t\n', 3000), 2, 'same multiset');
    assert.equal(await rewrite('b\r\na\r\nb\r\n', 4000), 2, 'line endings do not count');
    await put('oversize.ts', 'x\n'.repeat(256 * 1024 + 1));
    assert.equal((await scanner.scan()).metrics.sessionLines, 2);
  });

  test('reads a blueprint when one exists', async () => {
    assert.equal(await readBlueprint(root), null);
    await put('.codecrane/blueprint.json', '{"archetype":"cabin"}');
    assert.deepEqual(await readBlueprint(root), { archetype: 'cabin' });
  });
});

describe('floating window', () => {
  test('asks the page for its window view', async () => {
    const { windowUrl } = await import('./window.ts');
    assert.equal(windowUrl('http://localhost:4747'), 'http://localhost:4747/?view=window');
  });

  test('picks the build for the platform', async () => {
    const { windowProgram } = await import('./window.ts');
    const all = (): boolean => true;
    assert.equal(windowProgram('darwin', undefined, all)?.kind, 'swift');
    assert.equal(windowProgram('darwin', 'tauri', all)?.kind, 'tauri');
    assert.equal(windowProgram('linux', undefined, all)?.kind, 'tauri');
    const win = windowProgram('win32', undefined, all);
    assert.equal(win?.kind, 'tauri');
    assert.ok(win?.path.endsWith('codecrane-window.exe'));
  });

  test('falls back to the other build on macOS, and to nothing when none is built', async () => {
    const { windowProgram } = await import('./window.ts');
    const onlyTauri = (path: string): boolean => path.includes('tauri');
    assert.equal(windowProgram('darwin', undefined, onlyTauri)?.kind, 'tauri');
    const onlySwift = (path: string): boolean => path.includes('macos');
    assert.equal(windowProgram('darwin', 'tauri', onlySwift)?.kind, 'swift');
    assert.equal(windowProgram('linux', undefined, onlySwift), null);
    assert.equal(windowProgram('darwin', undefined, () => false), null);
  });

  test('the published package carries one window per platform', async () => {
    const { shippedPath, windowProgram } = await import('./window.ts');
    const shipped = (path: string): boolean => /[\\/]bin[\\/]/.test(path);
    assert.equal(windowProgram('darwin', undefined, shipped, 'arm64')?.kind, 'swift');
    assert.equal(windowProgram('darwin', undefined, shipped, 'arm64')?.path, shippedPath('darwin', 'x64'));
    const linux = windowProgram('linux', undefined, shipped, 'x64');
    assert.equal(linux?.kind, 'tauri');
    assert.ok(linux?.path.includes('linux-x64'));
    assert.ok(windowProgram('win32', undefined, shipped, 'arm64')?.path.includes('win32-arm64'));
  });

  test('finds its own package folder from anywhere inside it', async () => {
    const { packageRoot, pagesDir, hookScript } = await import('./paths.ts');
    const root = packageRoot();
    assert.ok(existsSync(join(root, 'package.json')));
    assert.equal(packageRoot(join(root, 'src', 'core', 'deep', 'file.ts')), root);
    assert.equal(pagesDir(root), join(root, 'dist'));
    assert.equal(hookScript(root), join(root, 'lib', 'hook.mjs'));
  });

  test('each build is told how to follow the launcher', async () => {
    const { followArgs } = await import('./window.ts');
    assert.deepEqual(followArgs('swift', 123), ['--parent', '123']);
    assert.deepEqual(followArgs('tauri', 123), ['--watch-stdin']);
  });
});

describe('a project in git', () => {
  const run = (cwd: string, ...args: string[]): Promise<void> =>
    new Promise((resolve, reject) => {
      execFile('git', ['-C', cwd, ...args], { windowsHide: true }, (err) => (err ? reject(err) : resolve()));
    });
  let base = '';
  before(async () => {
    delete process.env.GIT_CEILING_DIRECTORIES;
    base = await mkdtemp(join(tmpdir(), 'codecrane-git-'));
    const repo = join(base, 'original');
    await mkdir(join(repo, 'packages', 'a'), { recursive: true });
    await writeFile(join(repo, 'packages', 'a', 'x.ts'), 'x\n');
    await run(repo, 'init', '-q');
    await run(repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'first');
    await run(base, 'clone', '-q', repo, join(base, 'renamed-clone'));
  });
  after(async () => {
    process.env.GIT_CEILING_DIRECTORIES = tmpdir();
    await rm(base, { recursive: true, force: true });
  });

  test('a clone under another folder name is the same project', async () => {
    const original = await projectIdentity(join(base, 'original'));
    assert.match(original, /^[0-9a-f]{40}:$/);
    assert.equal(await projectIdentity(join(base, 'renamed-clone')), original);
  });

  test('refreshes after branch switches, merges and stashes without adding deliveries', async () => {
    const repo = join(base, 'operations');
    await mkdir(repo);
    const git = (...args: string[]) => run(repo, ...args);
    const put = (contents: string) => writeFile(join(repo, 'main.ts'), contents);
    const commit = (message: string) => git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qam', message);
    await git('init', '-qb', 'main');
    await put('main\n');
    await git('add', 'main.ts');
    await commit('initial');
    // Including a same-commit switch tests the symbolic HEAD on its own.
    await git('branch', 'same');
    await git('switch', '-qc', 'other');
    await put('other\nbranch\n');
    await commit('other branch');

    const worktree = join(base, 'worktree');
    await git('worktree', 'add', '-q', worktree, 'main');
    const work = (...args: string[]) => run(worktree, ...args);
    const scanner = new Scanner(worktree);
    const scan = async (loc: number, session: number): Promise<void> => {
      const snapshot = await scanner.scan();
      assert.equal(snapshot.loc, loc);
      assert.equal(snapshot.metrics.sessionLines, session);
    };
    await scan(1, 0);
    await work('switch', '-q', 'same');
    await scan(1, 0);
    await work('switch', '-q', '--detach', 'other');
    await scan(2, 0);
    await work('switch', '-q', 'main');
    await scan(1, 0);
    await work('merge', '--ff-only', 'other');
    await scan(2, 0);

    const file = join(worktree, 'main.ts');
    await writeFile(file, 'edited\nbranch\nwork\n');
    await scan(3, 3);
    await work('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qam', 'my work');
    await scan(3, 3);
    await writeFile(file, 'edited\nbranch\nwork\nstashed\n');
    await scan(4, 4);
    await work('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'stash', 'push', '-q');
    await scan(3, 4);
    await work('stash', 'pop', '-q');
    await scan(4, 4);
    await writeFile(file, 'edited\nbranch\nwork\nstashed\nmore\n');
    await scan(5, 5);
  });

  test('skips exact stash and restore contents while counting ordinary edits', async () => {
    const repo = join(base, 'copies');
    const folder = join(repo, 'sub folder');
    await mkdir(folder, { recursive: true });
    const git = (...args: string[]) => run(repo, ...args);
    const put = (contents: string) => writeFile(join(folder, 'main file.ts'), contents);
    const path = 'sub folder/main file.ts';
    await git('init', '-q');
    await git('config', 'core.autocrlf', 'true');
    await put('head\n');
    await git('add', path);
    await git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'initial');
    await put('stashed\nsecond\n');
    await git('stash', 'push', '-q');
    // Test project-relative Git lookups and a stash other than the newest one.
    await put('newer stash\n');
    await git('stash', 'push', '-q');
    const scanner = new Scanner(folder);
    const scan = async (loc: number, sessionLines: number) => {
      const snapshot = await scanner.scan();
      assert.equal(snapshot.loc, loc);
      assert.equal(snapshot.metrics.sessionLines, sessionLines);
    };
    await scan(1, 0);
    await git('stash', 'apply', '-q', 'stash@{1}');
    await scan(2, 0);
    await git('restore', '--', path);
    await scan(1, 0);
    await put('staged\nnew\nline\n');
    await scan(3, 4);
    await git('add', path);
    await put('staged\nnew\nline\nunstaged\n');
    await scan(4, 5);
    await git('checkout', '--', path);
    await scan(3, 5);
    await git('restore', '--staged', '--worktree', '--', path);
    await scan(1, 5);
    await put('typed after restore\nextra\n');
    await scan(2, 8);

    await git('add', path);
    await git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'conflicting edit');
    await scan(2, 8);
    await assert.rejects(git('stash', 'apply', '-q', 'stash@{1}'));
    const conflict = await scanner.scan();
    assert.equal(conflict.files, 1);
    assert(conflict.loc > 2);
    assert((conflict.metrics.sessionLines ?? 0) > 8);
  });

  test('a folder inside a repository is a project of its own', async () => {
    const whole = await projectIdentity(join(base, 'original'));
    const part = await projectIdentity(join(base, 'original', 'packages', 'a'));
    assert.equal(part, `${whole}packages/a/`);
    assert.notEqual(strHash(part), strHash(whole));
  });
});

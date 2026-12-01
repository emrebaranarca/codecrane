// Launches the floating window, a small native program that shows the page.
//
// There are two builds of it that speak the same protocol: a Swift one for
// macOS, and a Tauri one for Windows and Linux (which also runs on macOS).

import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { packageRoot } from './paths.ts';

export type WindowKind = 'swift' | 'tauri';

export interface WindowProgram {
  path: string;
  kind: WindowKind;
}

/** Where a build of the window program lands when it is built in this repository. */
export function windowPath(kind: WindowKind, platform: NodeJS.Platform, root: string = packageRoot()): string {
  if (kind === 'swift') return join(root, 'native', 'macos', 'build', 'codecrane-window');
  const name = platform === 'win32' ? 'codecrane-window.exe' : 'codecrane-window';
  return join(root, 'native', 'tauri', 'target', 'release', name);
}

/** Where the published package carries the window program for a platform. */
export function shippedPath(platform: NodeJS.Platform, arch: string, root: string = packageRoot()): string {
  // The macOS build is universal, so it needs no architecture in its path.
  if (platform === 'darwin') return join(root, 'bin', 'darwin', 'codecrane-window');
  const name = platform === 'win32' ? 'codecrane-window.exe' : 'codecrane-window';
  return join(root, 'bin', `${platform}-${arch}`, name);
}

/**
 * The window program to use here, or null if there is none.
 *
 * macOS prefers the Swift build, which stays out of the Dock's way and never
 * takes focus. Set CODECRANE_WINDOW=tauri to use the Tauri build there instead.
 * A fresh local build wins over the copy the package ships.
 */
export function windowProgram(
  platform: NodeJS.Platform = process.platform,
  prefer: string | undefined = process.env.CODECRANE_WINDOW,
  exists: (path: string) => boolean = existsSync,
  arch: string = process.arch,
): WindowProgram | null {
  const built = (kind: WindowKind): WindowProgram => ({ path: windowPath(kind, platform), kind });
  const shipped: WindowProgram = {
    path: shippedPath(platform, arch),
    kind: platform === 'darwin' ? 'swift' : 'tauri',
  };
  let candidates = [built('tauri'), shipped];
  if (platform === 'darwin') {
    candidates =
      prefer === 'tauri' ? [built('tauri'), built('swift'), shipped] : [built('swift'), shipped, built('tauri')];
  }
  return candidates.find((c) => exists(c.path)) ?? null;
}

/** The page address the window should load. */
export function windowUrl(base: string): string {
  return `${base}/?view=window`;
}

/** Arguments that make a window follow this process: when we die, it closes. */
export function followArgs(kind: WindowKind, pid: number): string[] {
  // The Swift build polls our pid. The Tauri build watches its stdin, which we
  // hold open and never write to; that works the same on every platform.
  return kind === 'swift' ? ['--parent', String(pid)] : ['--watch-stdin'];
}

export interface FloatingWindow {
  /** Resolves once the window is on screen, or rejects if it could not start. */
  ready: Promise<void>;
  /** Resolves with the exit code when the window goes away, however that happens. */
  closed: Promise<number | null>;
  close(): void;
}

/** Start the window for a running service. It closes itself if this process dies. */
export function openWindow(program: WindowProgram, base: string): FloatingWindow {
  const child: ChildProcess = spawn(
    program.path,
    ['--url', windowUrl(base), ...followArgs(program.kind, process.pid)],
    { stdio: [program.kind === 'tauri' ? 'pipe' : 'ignore', 'pipe', 'inherit'] },
  );

  const closed = new Promise<number | null>((resolve) => {
    child.once('exit', (code) => resolve(code));
    child.once('error', () => resolve(null));
  });

  const ready = new Promise<void>((resolve, reject) => {
    let seen = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      seen += chunk.toString('utf8');
      if (seen.includes('"event":"ready"')) resolve();
    });
    child.once('error', reject);
    void closed.then((code) => reject(new Error(`the window exited early (code ${code})`)));
  });

  return { ready, closed, close: () => void child.kill() };
}

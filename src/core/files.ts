// Which files belong to a project, and which of them count as code.

import { execFile } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

/** Extensions whose lines count toward the building. Data formats like JSON and CSV do not. */
const COUNTED = new Set([
  'ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs',
  'py', 'rb', 'go', 'rs', 'java', 'kt', 'kts', 'swift', 'm', 'mm',
  'c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'cs', 'fs', 'php', 'scala',
  'clj', 'cljs', 'ex', 'exs', 'erl', 'hs', 'ml', 'lua', 'dart', 'r', 'jl', 'zig', 'nim',
  'sh', 'bash', 'zsh', 'fish', 'ps1', 'sql', 'graphql', 'proto',
  'html', 'htm', 'css', 'scss', 'sass', 'less', 'vue', 'svelte', 'astro',
  'md', 'mdx', 'rst', 'tex',
  'yaml', 'yml', 'toml', 'tf', 'gradle', 'cmake',
]);

/** Folders skipped wherever they appear, tracked by git or not. */
const NEVER = new Set(['.git', 'node_modules', '.codecrane', 'vendor', 'third_party']);

/** Extra folders skipped when there is no .gitignore to consult. */
const BUILD_OUTPUT = new Set([
  'dist', 'build', 'out', 'target', 'coverage', '.next', '.nuxt', '.svelte-kit', '.turbo',
  '.cache', '__pycache__', '.venv', 'venv', 'env', '.tox', '.gradle', '.idea', '.vscode',
  'Pods', 'DerivedData', 'bin', 'obj',
]);

const GENERATED = /(\.min\.(js|css)|\.bundle\.js|\.generated\.\w+|\.pb\.go|\.d\.ts)$/;

/** True when a project-relative path (forward slashes) should count toward the building. */
export function isCounted(path: string): boolean {
  const parts = path.split('/');
  for (let i = 0; i < parts.length - 1; i++) {
    // Folders that start with a dot hold tool settings (.github, .claude, .vscode), not the project.
    if (NEVER.has(parts[i]) || parts[i].startsWith('.')) return false;
  }
  const name = parts[parts.length - 1];
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return false;
  if (GENERATED.test(name)) return false;
  return COUNTED.has(name.slice(dot + 1).toLowerCase());
}

function gitFiles(root: string): Promise<string[] | null> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['-C', root, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'],
      { maxBuffer: 256 * 1024 * 1024, windowsHide: true, timeout: 30000 },
      (err, stdout) => {
        if (err) resolve(null);
        else resolve(stdout.split('\0').filter((p) => p.length > 0));
      },
    );
  });
}

async function walk(root: string, rel: string, out: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(join(root, rel), { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const path = rel === '' ? e.name : `${rel}/${e.name}`;
    if (e.isDirectory()) {
      if (NEVER.has(e.name) || BUILD_OUTPUT.has(e.name)) continue;
      await walk(root, path, out);
    } else if (e.isFile()) {
      out.push(path);
    }
  }
}

/**
 * Project-relative paths of every countable file. Inside a git repository
 * this honors .gitignore; elsewhere it skips the usual build folders.
 */
export async function listFiles(root: string): Promise<string[]> {
  let all = await gitFiles(root);
  if (all === null) {
    all = [];
    await walk(root, '', all);
  }
  return all.filter(isCounted);
}

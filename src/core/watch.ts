import { watch } from 'node:fs';

/** Quiet time after the last change before the callback runs, in milliseconds. */
const SETTLE_MS = 200;
/** Rescan interval when the platform cannot watch a tree. */
const POLL_MS = 2000;

/** True for paths whose changes never affect the building. */
export function isNoise(path: string): boolean {
  const first = path.split(/[\\/]/, 1)[0];
  return first === '.git' || first === 'node_modules';
}

/**
 * Call `onChange` shortly after anything under `root` changes. Bursts of
 * edits collapse into one call. Returns a function that stops watching.
 */
export function watchTree(root: string, onChange: () => void): () => void {
  let timer: NodeJS.Timeout | null = null;
  const schedule = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onChange();
    }, SETTLE_MS);
  };

  let poll: NodeJS.Timeout | null = null;
  const startPolling = (): void => {
    if (poll === null) poll = setInterval(onChange, POLL_MS);
  };

  let watcher: ReturnType<typeof watch> | null = null;
  try {
    watcher = watch(root, { recursive: true }, (_event, filename) => {
      if (filename !== null && isNoise(filename)) return;
      schedule();
    });
    watcher.on('error', () => {
      watcher?.close();
      watcher = null;
      startPolling();
    });
  } catch {
    startPolling();
  }

  return () => {
    watcher?.close();
    if (timer !== null) clearTimeout(timer);
    if (poll !== null) clearInterval(poll);
  };
}

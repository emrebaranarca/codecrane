// Reads a test run's result out of what the integrated terminal showed.
// Kept free of the `vscode` module so it can be tested with plain Node.

import { isTestCommand, parseFailures } from '../../src/core/tests.ts';

/** How much of a command's output is kept. Test runners print their summary last. */
export const TAIL_CHARS = 256 * 1024;

// Shell integration marks up the terminal stream with OSC sequences (ESC ] ... BEL or ESC \).
const OSC = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const CSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

/** Terminal data as plain lines: no escape sequences, no carriage returns. */
export function cleanTerminal(raw: string): string {
  return raw.replace(OSC, '').replace(CSI, '').replace(/\r/g, '');
}

/** True for a command line worth listening to. Our own wrapper already records its result. */
export function isWatchedCommand(commandLine: string): boolean {
  return isTestCommand(commandLine) && !/\bcodecrane\s+test\b/.test(commandLine);
}

/**
 * Failing tests in a finished terminal command, or null if it tells us nothing.
 *
 * `exitCode` is undefined when the shell did not report one, which is what
 * happens when the user cancels with Ctrl+C. Then only a summary counts.
 */
export function captureResult(output: string, exitCode: number | undefined): number | null {
  const counted = parseFailures(cleanTerminal(output));
  if (counted !== null) return exitCode !== undefined && exitCode !== 0 ? Math.max(1, counted) : counted;
  if (exitCode === undefined) return null;
  return exitCode === 0 ? 0 : 1;
}

/** Collects the tail of a command's output as it streams in. */
export class Tail {
  private text = '';

  push(chunk: string): void {
    this.text = (this.text + chunk).slice(-TAIL_CHARS);
  }

  get value(): string {
    return this.text;
  }
}

/**
 * The page the sidebar view shows: a frame around the local service's page,
 * and one small script that tells the extension when that page has drawn.
 */
export function viewHtml(origin: string, nonce: string, dark = true): string {
  // The framed page is drawn for a dark backdrop. Saying we are dark too lets it
  // stay see-through, so the building stands on the side bar's own color. In a
  // light theme the schemes differ and the page keeps its dark backdrop, as a card.
  const scheme = dark ? '\n    <meta name="color-scheme" content="dark" />' : '';
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />${scheme}
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src ${origin}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
    <style>
      html, body { height: 100%; margin: 0; padding: 0; overflow: hidden; }
      iframe { display: block; width: 100%; height: 100%; border: 0; }
    </style>
  </head>
  <body>
    <iframe src="${origin}/?view=window" title="CodeCrane"></iframe>
    <script nonce="${nonce}">
      const editor = acquireVsCodeApi();
      window.addEventListener('message', (event) => {
        // Only the framed page's word is taken, and only this one word.
        if (event.origin === ${JSON.stringify(origin)} && event.data === 'codecrane:drawn') editor.postMessage('drawn');
      });
    </script>
  </body>
</html>`;
}

/** What the view shows when there is nothing to draw. */
export function emptyHtml(message: string): string {
  const safe = message.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] ?? c);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
    <style>body { padding: 12px; color: var(--vscode-descriptionForeground); font: 13px var(--vscode-font-family); }</style>
  </head>
  <body>${safe}</body>
</html>`;
}

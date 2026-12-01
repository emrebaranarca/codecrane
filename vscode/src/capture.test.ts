import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { TAIL_CHARS, Tail, captureResult, cleanTerminal, emptyHtml, isWatchedCommand, viewHtml } from './capture.ts';

describe('reading the integrated terminal', () => {
  test('strips what the terminal and shell integration add', () => {
    const raw = '\x1b]633;C\x07\x1b[1mTests:\x1b[22m  \x1b[31m2 failed\x1b[39m, 5 total\r\n\x1b]633;D;1\x07';
    assert.equal(cleanTerminal(raw), 'Tests:  2 failed, 5 total\n');
    assert.equal(cleanTerminal('a\x1b]0;title\x1b\\b'), 'ab', 'an OSC ended by ESC backslash');
  });

  test('a summary is read through the escape sequences', () => {
    const raw = '\x1b]633;C\x07# tests 2\r\n# pass 1\r\n# fail 1\r\n\x1b]633;D;1\x07';
    assert.equal(captureResult(raw, 1), 1);
    assert.equal(captureResult('\x1b[32m# pass 4\x1b[0m\r\n# fail 0\r\n', 0), 0);
  });

  test('without a summary the exit code decides', () => {
    assert.equal(captureResult('compiled\r\n', 0), 0);
    assert.equal(captureResult('boom\r\n', 2), 1);
  });

  test('a run that was cancelled tells us nothing, unless it got as far as a summary', () => {
    assert.equal(captureResult('running...\r\n^C', undefined), null);
    assert.equal(captureResult('# fail 3\r\n', undefined), 3);
  });

  test('a failed run failed something, even if the summary says zero', () => {
    assert.equal(captureResult('# fail 0\r\n', 1), 1);
  });

  test('listens to test commands, but not to our own wrapper, which records for itself', () => {
    assert.equal(isWatchedCommand('npm test'), true);
    assert.equal(isWatchedCommand('node --test math.test.js'), true);
    assert.equal(isWatchedCommand('npx codecrane test -- npm test'), false);
    assert.equal(isWatchedCommand('git status'), false);
  });

  test('keeps only the end of a long output, where the summary is', () => {
    const tail = new Tail();
    tail.push('x'.repeat(TAIL_CHARS));
    tail.push('\n# fail 2\n');
    assert.equal(tail.value.length, TAIL_CHARS);
    assert.equal(captureResult(tail.value, 1), 2);
  });
});

describe('the view', () => {
  test('frames the local page, and allows only its own one script', () => {
    const html = viewHtml('http://localhost:4747', 'abc123');
    assert.ok(html.includes('<iframe src="http://localhost:4747/?view=window"'));
    assert.ok(html.includes("default-src 'none'; frame-src http://localhost:4747;"));
    assert.ok(html.includes("script-src 'nonce-abc123'"));
    assert.equal(html.match(/<script/g)?.length, 1);
    assert.ok(html.includes('<script nonce="abc123">'));
    assert.ok(html.includes('event.origin === "http://localhost:4747"'));
  });

  test('matches the page\'s dark scheme in a dark theme, and not in a light one', () => {
    assert.ok(viewHtml('http://localhost:4747', 'n', true).includes('<meta name="color-scheme" content="dark" />'));
    assert.ok(!viewHtml('http://localhost:4747', 'n', false).includes('color-scheme'));
  });

  test('a message is shown as text, never as markup', () => {
    assert.ok(emptyHtml('<b>hi</b> & bye').includes('&lt;b&gt;hi&lt;/b&gt; &amp; bye'));
  });
});

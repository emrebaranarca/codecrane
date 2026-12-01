// Runs inside the editor's extension host. Exercises the extension for real:
// the view, the local service, the commands, and a test run in the terminal.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (message) => console.log(`[codecrane] ${message}`);

async function until(what, check, ms = 20000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(200);
  }
}

exports.run = async function run() {
  const extension = vscode.extensions.getExtension('codecrane.codecrane');
  assert.ok(extension, 'the extension is loaded');
  const api = await extension.activate();
  const root = api.root();
  assert.ok(root, 'a folder is open');
  log(`editor ${vscode.env.appName} ${vscode.version}`);

  // Until the building is shown, the extension leaves the project alone.
  assert.equal(api.url(), null, 'no service before the building is shown');
  assert.ok(!fs.existsSync(path.join(root, '.codecrane')), 'no .codecrane before the building is shown');
  log('ok   stays out of a project until its building is shown');

  await vscode.commands.executeCommand('codecrane.building.focus');
  const url = await until('the local service', () => api.url());
  const state = async () => (await fetch(`${url}/state`)).json();
  const first = await state();
  assert.equal(first.name, path.basename(root));
  assert.equal(first.files, 2);
  log(`ok   showing the view starts the service (${first.loc} lines in ${first.files} files)`);

  const page = await (await fetch(`${url}/?view=window`)).text();
  assert.ok(page.includes('<canvas'), 'the page is served from the extension');
  log('ok   serves the page from inside the extension');

  await until('the building to be drawn inside the view', () => api.drawn());
  log('ok   the building is drawn inside the view');

  fs.writeFileSync(path.join(root, 'src', 'more.js'), 'const x = 1;\nconst y = 2;\nconst z = 3;\n');
  await until('the edit to reach the building', async () => (await state()).loc === first.loc + 3);
  log('ok   an edit reaches the building');

  await vscode.commands.executeCommand('codecrane.chooseBuilding', 'factory', 'The test says so.');
  const chosen = await until('the building type', async () => {
    const s = await state();
    return s.archetype === 'factory' ? s : null;
  });
  assert.equal(chosen.reason, 'The test says so.');
  log('ok   the command chooses the building type');

  // A test run in the integrated terminal becomes cracks. This needs the
  // shell to cooperate with the editor, which not every shell does.
  const terminal = vscode.window.createTerminal({ name: 'codecrane test', cwd: root });
  terminal.show();
  let integration;
  try {
    integration = await until('shell integration', () => terminal.shellIntegration, 15000);
  } catch {
    log('SKIP a test run in the terminal becomes cracks (no shell integration in this terminal)');
  }
  if (integration) {
    integration.executeCommand('node --test math.test.js');
    await until('the failing test to be recorded', async () => (await state()).metrics.failingTests === 1, 30000);
    log('ok   a failing test run in the terminal becomes a crack');
  }

  // For looking at the result by hand: keep the window open for a while.
  const hold = Number(process.env.CODECRANE_HOLD_MS || 0);
  if (hold > 0) {
    log(`holding the window open for ${hold} ms`);
    await sleep(hold);
  }
  log('done');
};

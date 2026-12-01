// CodeCrane for VS Code and the editors built on it.
//
// It runs the same core as the `codecrane` command, inside the editor: a
// local service that watches the open folder, shown in a view under the
// Explorer. Tests run in the integrated terminal become cracks.

import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { ARCHETYPE_IDS, writeBlueprint } from '../../src/core/blueprint.ts';
import { readRun } from '../../src/core/run.ts';
import { type RunningServer, startServer } from '../../src/core/server.ts';
import { updateStatus } from '../../src/core/status.ts';
import { findProject } from '../../src/core/testrun.ts';
import type { ArchetypeId } from '../../src/site/archetype.ts';
import { Tail, captureResult, emptyHtml, isWatchedCommand, viewHtml } from './capture.ts';

const VIEW_ID = 'codecrane.building';
const DEFAULT_PORT = 4747;

const TYPES: Record<ArchetypeId, string> = {
  tower: 'A product with many parts that keeps growing',
  cabin: 'Small, personal, crafted: a library, a CLI tool, a hobby project',
  factory: 'Something that processes: services, APIs, pipelines, build tooling',
  prefab: 'Scripts, prototypes, experiments',
};

/** What the extension exposes to tests and to other extensions. */
export interface Api {
  /** The folder being drawn, or null when no folder is open. */
  root(): string | null;
  /** Address of the local service, or null until the building has been shown. */
  url(): string | null;
  /** True once the page inside the view has drawn the building. */
  drawn(): boolean;
}

let server: RunningServer | null = null;

export function activate(context: vscode.ExtensionContext): Api {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
  const pages = join(context.extensionPath, 'pages');
  let url: string | null = null;
  let drawn = false;
  let starting: Promise<string | null> | null = null;

  /** Start the local service once, or join the one `codecrane` already runs for this folder. */
  const ensure = (): Promise<string | null> => {
    starting ??= (async () => {
      if (root === null) return null;
      const running = await readRun(root);
      if (running !== null) {
        url = running.url;
      } else {
        server = await startServer({ root, staticDir: pages, port: DEFAULT_PORT });
        url = server.url;
      }
      return url;
    })();
    return starting;
  };

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(VIEW_ID, {
      async resolveWebviewView(view) {
        // The framed page draws with a script, and a frame inherits its host's limits.
        view.webview.options = { enableScripts: true };
        try {
          const local = await ensure();
          if (local === null) {
            view.webview.html = emptyHtml('Open a folder to see its building.');
            return;
          }
          // Through asExternalUri so it also works when the editor is connected to a remote machine.
          const external = await vscode.env.asExternalUri(vscode.Uri.parse(local));
          view.webview.onDidReceiveMessage((message) => {
            if (message === 'drawn') drawn = true;
          });
          const origin = external.toString().replace(/\/$/, '');
          const render = (): void => {
            const kind = vscode.window.activeColorTheme.kind;
            const dark = kind === vscode.ColorThemeKind.Dark || kind === vscode.ColorThemeKind.HighContrast;
            view.webview.html = viewHtml(origin, randomBytes(16).toString('hex'), dark);
          };
          render();
          const themed = vscode.window.onDidChangeActiveColorTheme(render);
          view.onDidDispose(() => themed.dispose());
        } catch (err) {
          view.webview.html = emptyHtml(`CodeCrane could not start: ${err instanceof Error ? err.message : String(err)}`);
        }
      },
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('codecrane.chooseBuilding', async (type?: string, reason?: string) => {
      if (root === null) {
        void vscode.window.showInformationMessage('Open a folder first.');
        return;
      }
      let archetype = ARCHETYPE_IDS.find((id) => id === type);
      // Called from the palette: ask. Called with arguments: just do it.
      if (archetype === undefined) {
        const picked = await vscode.window.showQuickPick(
          ARCHETYPE_IDS.map((id) => ({ label: id, description: TYPES[id] })),
          { placeHolder: 'What kind of building is this project?' },
        );
        if (picked === undefined) return;
        archetype = picked.label as ArchetypeId;
        reason = await vscode.window.showInputBox({ prompt: 'Why? One sentence (optional)' });
      }
      const text = reason?.trim();
      await writeBlueprint(root, text ? { archetype, reason: text } : { archetype });
    }),
    vscode.commands.registerCommand('codecrane.openInBrowser', async () => {
      const local = await ensure();
      if (local !== null) await vscode.env.openExternal(await vscode.env.asExternalUri(vscode.Uri.parse(local)));
    }),
  );

  // Tests run in the integrated terminal, by a person or by an agent, become cracks.
  // Only where CodeCrane is in use: we do not create .codecrane in a project that never asked for it.
  const inUse = (): boolean => root !== null && (url !== null || existsSync(join(root, '.codecrane')));
  const running = new Map<vscode.TerminalShellExecution, Tail>();
  context.subscriptions.push(
    vscode.window.onDidStartTerminalShellExecution((event) => {
      if (!inUse() || !isWatchedCommand(event.execution.commandLine.value)) return;
      const tail = new Tail();
      running.set(event.execution, tail);
      // read() only yields what is written after it is called, so call it right away.
      const stream = event.execution.read();
      void (async () => {
        for await (const chunk of stream) tail.push(chunk);
      })();
    }),
    vscode.window.onDidEndTerminalShellExecution(async (event) => {
      const tail = running.get(event.execution);
      if (tail === undefined || root === null) return;
      running.delete(event.execution);
      // The end event can arrive a moment before the last of the output.
      await new Promise((resolve) => setTimeout(resolve, 150));
      const failing = captureResult(tail.value, event.exitCode);
      if (failing === null) return;
      const cwd = event.execution.cwd?.fsPath;
      await updateStatus(cwd === undefined ? root : findProject(cwd), { failingTests: failing });
    }),
  );

  return { root: () => root, url: () => url, drawn: () => drawn };
}

export async function deactivate(): Promise<void> {
  await server?.close();
  server = null;
}

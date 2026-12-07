# CodeCrane

Your codebase as a living construction site.

Software is invisible. A civil engineer can point at a bridge; a programmer
has nothing to point at. CodeCrane gives your project a body: a small
pixel-art building in the corner of your screen that grows as you and your
coding agent write code.

![The floating window: a mountain lodge with a tower crane](docs/codecrane.png)

- Write code and a floor goes up, wall by wall, with a tower crane hauling the material.
- Delete code and floors come down.
- Every few lines count: scaffolding climbs towards the next floor, and the day's work piles up as pallets by the crane.
- Keep going and the site around it grows: a yard past 5,000 lines, a compound past 30,000, a small district on the way to a million.
- Break a test and a crack runs down the facade.
- Each project gets the building that fits it: an office tower, a mountain lodge, a factory, a stack of prefab containers, a castle, a library, a data center, a lighthouse, a pagoda, a windmill, a dam, a bridge, a market hall, an observatory, a launch pad, a theater, a fun fair, a train station, a giant robot, a botanical garden, an airship port, a container port, a volcano with a secret lab, a clock tower, a crystal mine, a treehouse village, an ancient dig or a giant jukebox.
- No two projects look alike. A project's own fingerprint picks its colors, windows, roof and surroundings, and it always gets the same building back.

![One of each of the twenty-eight kinds of building](docs/buildings.png)

![Scaffolding at 0, 20, 50 and 90 percent of the way to the next step, then a day's deliveries](docs/progress.png)

![The same four kinds at a thousand, ten thousand, a hundred thousand and a million lines](docs/scale.png)

It stays with you for as long as the session runs, and picks up where it left off the next day.

## Start

The easy way is to ask your coding agent. Paste this into Claude Code, Codex
or any agent that can run commands, in the project you want to see:

```
Set up CodeCrane in this project: https://codecrane.tech/llms.txt
```

It connects itself, opens the building and picks the kind that suits the
project. Or install the editor extension (see [In your editor](#in-your-editor)).
Or run it yourself, in a project folder:

```
npx codecrane
```

The building appears in the bottom-right corner of your screen. Drag it to
move it. Right-click it to change its size or quit.

To start it in the background and get your terminal back:

```
npx codecrane --detach
npx codecrane stop
```

## Share it

![This repository being built, from its first commit to today](docs/timelapse.gif)

```sh
npx codecrane snapshot [folder]
npx codecrane timelapse [folder]
```

The snapshot writes `codecrane.png` with the project's current building, scaffold
progress and recorded test cracks. It starts with completed floors
(`--finished`) and includes a project caption unless you pass `--no-caption`.
The caption scales with the building width and wraps as needed.

The timelapse writes `codecrane.gif`, a 12-second animation at 12 fps with a
two-second hold at the end. The empty plot appears for about half a second.
The export probes first-parent commits and selects up to 60 keyframes based on
changes in counted lines, with some weight given to quiet stretches of history.
It includes the first commit and HEAD. Larger changes get more screen time.
Shorter or lower-frame-rate exports use fewer keyframes. The layout follows HEAD's
module boundaries and slot order. Earlier modules absent at HEAD contribute to
the caption totals and are omitted from the building. Use `--seconds N`, `--fps N`, or
`--max-size MB` (default 8 MiB) to adjust it. A history with fewer than two
commits exits with status 1. Automatic GIF sizing starts at the largest whole
scale that fits a 1,200 px long side, with native size as the minimum. It checks
the byte budget and reduces scale before reducing frame rate. GIFs keep up to
255 exact opaque colors. Above that, rare colors map to nearby colors without
dithering, and the CLI reports the reduction.

Both commands work offline without a running service. They accept
`--out FILE` (relative paths start in the current directory), `--scale N`
(whole pixels per art pixel), and `--background sky|dark|transparent`.
By default they write into the project folder with a sky background. Timelapse
reads Git trees and blobs directly. Its last metrics match a fresh scan of a
clean HEAD for regular files whose working-tree contents match the blobs.
Historical symlinks are skipped. Working-tree edits, untracked files and
checkout filters can cause differences.

## Connect your coding agent

```
npx codecrane init
```

This finds the coding agents installed on your machine and adds hooks for each
to the project. From then on, while one of them works in the project, the
building shows it.

| Agent | Shows the agent at work | Failing tests become cracks |
| --- | --- | --- |
| Claude Code (terminal and desktop app) | Yes | Yes |
| Codex (terminal and desktop app) | Yes | Yes |
| Antigravity (app, terminal and IDE) | Yes | Yes, when the agent runs tests through `codecrane test` (see below) |

The building itself grows with any tool, including agents running a local
model: CodeCrane watches the files, not who writes them.

What `init` writes:

- `.codecrane/hook.mjs`: one small script that all the agents call.
- Claude Code: `.claude/settings.local.json`, and a skill.
- Codex: `.codex/hooks.json`. Codex ignores a project's hooks until you have
  trusted the project and reviewed the hooks: open the project in Codex and
  accept it, then run `/hooks`, or open Settings > Hooks in the app.
- Antigravity: `.agents/hooks.json`.
- `AGENTS.md`: a short section, when Codex or Antigravity is connected. It
  tells the agent to run tests through `codecrane test` and how to pick the
  building type. Skip it with `--no-agents-md`.

To connect only some of them: `npx codecrane init --agent claude,codex`.
`npx codecrane init --remove` takes all of it out again and leaves your other
settings as they were.

In Claude Code, run `/codecrane-blueprint` and the agent reads the project,
picks the building type that fits it, and gives the building character: a
wall palette, a roof and so on, chosen for what the project is. Codex and
Antigravity do the same from the section in `AGENTS.md`. Without this, the
type is guessed from the project's size and the look comes from the project's
fingerprint alone.

## Any other agent, or none

Two commands work with every tool, because every coding agent can run a
command, and so can you:

```
npx codecrane test -- npm test
npx codecrane blueprint factory --reason "It processes orders."
```

`codecrane test` runs your test command exactly as given, shows its output and
exits with its exit code. On the way it reads how many tests failed, and those
become the cracks. This is how failing tests reach the building from an agent
whose hooks do not report test output (Antigravity), from an agent CodeCrane
has no hooks for, or from you.

`codecrane blueprint` chooses the building type, or shows the current one.

| Type | For |
| --- | --- |
| `tower` | A product with many parts and layers that keeps growing: web and mobile apps, platforms, monorepos |
| `cabin` | Something small, personal and crafted: a hobby project, a personal site, a small focused app |
| `factory` | Something that processes: backend services, APIs, pipelines, queue workers, compilers, build tooling |
| `prefab` | Quick and temporary: a handful of scripts, dotfiles, a prototype, an experiment |
| `castle` | Games, and anything that guards: authentication, security, access control |
| `library` | Code other people build on: a library, a package, an SDK, a framework |
| `datacenter` | Data and machine learning: models, training, analytics, storage, infrastructure |
| `lighthouse` | One tool that does one job: a command-line tool, a utility, a monitor, a bot |
| `pagoda` | Knowledge, built up in layers: courses, exercises, notes, documentation, algorithms, research |
| `windmill` | Something that keeps turning by itself: automations, crawlers, watchers, sync |
| `dam` | Something that holds back and lets through: databases, caches, message queues, rate limiters, proxies |
| `bridge` | Something that joins two sides: integrations, adapters, gateways, bindings, protocols, converters |
| `market` | Something that sells or trades: shops, checkouts, marketplaces, bookings, orders |
| `observatory` | Something that looks and finds: search, logging, tracing, observability, data exploration |
| `launchpad` | Something that ships: deployment, releases, CI and CD, packaging, a startup about to launch |
| `theater` | Something that puts on a show: video, streaming, animation, creative tools, presentations |
| `funfair` | Something made for fun: toys, playgrounds, party apps, jokes, hackathon projects, things for children |
| `station` | Something that moves things or people from place to place: transport, logistics, delivery, maps, travel, routing |
| `robot` | Something that acts on its own for someone: AI agents, assistants, chatbots, copilots |
| `greenhouse` | Something that is grown and cared for: starter templates, health and habit apps, food, nature and sustainability |
| `airship` | Something that carries messages and dispatches: chat, email, notifications, newsletters, webhooks |
| `harbor` | Something that packs, stores and moves cargo: containers, Docker and Kubernetes tooling, registries, uploads, file transfer |
| `volcano` | Something that runs hot: GPU and shader code, simulations, physics, high-performance and real-time computing |
| `clocktower` | Something that runs on time: schedulers, cron jobs, calendars, time trackers, reminders, workflows |
| `mine` | Something that digs for value in a heap: scrapers, data mining, extraction pipelines, parsers, log analysis |
| `treehouse` | Something people live in together: communities, forums, social apps, open source clubs, family apps |
| `pyramid` | Something old that is being uncovered or renewed: legacy code, migrations, refactoring, archives, history, emulators |
| `jukebox` | Something whose main job is making or playing sound: audio players, music, podcasts, speech, synthesizers |

It can also give the building character:

```
npx codecrane blueprint --options tower
npx codecrane blueprint tower --style palette=midnight --style roof=helipad
```

`--options` lists what can be chosen for each kind of building, and what kind
of project each palette suits: midnight for security and payments, pastel for
playful consumer apps, olive for science and data, and so on. Whatever you do
not choose is decided by the project's own fingerprint.

When no agent is connected, the building takes the code changing as the sign
that someone is at work.

### If you are an agent setting this up for someone

Run these in the project root. Neither needs input.

```
npx -y codecrane init
npx -y codecrane --detach
```

Then pick the building: read the README and the main manifest, choose one of
the types in the table above, and run
`npx -y codecrane blueprint <type> --reason "one sentence"`.

## In your editor

There is an extension for VS Code and the editors built on it (Cursor,
Antigravity IDE). It puts the building in a section of the Explorer side bar
and needs nothing installed beside it. Tests you or an agent run in the
integrated terminal become cracks.

- VS Code: [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=codecrane.codecrane)
- Cursor, Windsurf, VSCodium, Antigravity: [Open VSX Registry](https://open-vsx.org/extension/codecrane/codecrane)
  (uploaded, waiting for the registry's approval)

The floating window works beside any editor too: it sits on top of it.

## What becomes what

| In the code | In the building |
| --- | --- |
| Lines of code | Floors |
| Number of files | Footprint |
| Top-level folders | The main building and its wings |
| Failing tests | Cracks in the facade |
| The agent is working | Lights on in the crane cab; factory chimneys smoke, the data center's status lights race, the lighthouse and the windmill turn faster, the dam opens its gates, the bridge fills with traffic, the market opens more stalls, the observatory hunts across the sky, vapor pours off the rocket, the theater raises its curtain and shows a film, the fun fair's wheel turns and its roller coaster runs, trains come and go at the station, the giant robot wakes up and waves, the glass houses glow among butterflies and sprinklers, mail bags ride up the airship's tower, the port's gantry crane loads the ship, the volcano boils and smokes, gears turn and a pendulum swings in the clock tower, ore carts run at the mine, lanterns glow in the treehouse, glyphs light up on the pyramid, the jukebox spins its record |
| Code deleted | Floors taken down |

Size and shape come from the code. The look comes from the project itself:
its fingerprint is taken from the repository's first commit, so every clone of
a project draws the same building, and two projects with the same amount of
code still look different. There are thousands of combinations of wall
colors, window shapes, roofs and surroundings for each kind of building, and
millions for the tower. A castle gets its own stone, roofs, flags and moat; a
lighthouse its own bands, lantern and rock in the sea.

Two kinds are laid out in a row instead of as a main building with wings. On a
bridge every folder is a tower. A dam is one wall: every folder is a section of
it, and the whole wall is as high as the largest folder calls for.

A folder that holds most of the code (think `src/`) is opened into its own
subfolders, so a project does not collapse into one block. The five largest
folders get a building each; the rest share the last one.

Lines are counted in source, markup and documentation files. Data files (JSON,
CSV), generated files, anything in `.gitignore`, and files over 512 KB are left
out.

## Options

```
codecrane [folder] [options]      Show a project as a building.
codecrane stop [folder]           Stop the building for that project.
codecrane init [folder]           Connect the coding agents on this machine to it.
codecrane init [folder] --remove  Undo init.
codecrane test -- <command>       Run a test command; its failures become cracks.
codecrane blueprint [type]        Show or choose the building type.
codecrane snapshot [folder]       Export the current building as a PNG.
codecrane timelapse [folder]      Export first-parent Git history as an animated GIF.

  --detach      Start in the background and return.
  --browser     Use a browser tab instead of the floating window.
  --no-open     Show nothing; just serve the page.
  --port N      Port for the local page (default 4747).
  --agent LIST  With init: connect these instead (claude, codex, antigravity).
```

## What it touches

CodeCrane runs entirely on your machine.

- It reads your project's files to count lines. It sends nothing anywhere.
- It serves one page on `127.0.0.1`, reachable only from your computer.
- It writes to `.codecrane/` in your project: `blueprint.json` (the building
  type, meant to be committed) and runtime state that it keeps out of git.
- `init` writes each agent's hook settings in your project, as described above.
- It never runs your tests. It reads the result when your agent runs them.

## Platforms

| System | Floating window |
| --- | --- |
| macOS 12 or later | Yes |
| Windows 10 or later | Yes (needs WebView2, which Windows 10 and 11 normally have) |
| Linux, X11 | Yes (needs WebKitGTK 4.1) |
| Linux, Wayland | The window opens, but Wayland does not let a window place itself or stay on top |

Where there is no floating window, `codecrane` opens the building in a browser tab.

Requires Node.js 20 or later.

## Development

```
npm install
npm run dev              # the renderer demo, with fake data (and /gallery.html)
npm run live             # run from source against this folder
npm test                 # unit tests
node scripts/render-buildings.ts   # draw docs/buildings.png
node scripts/render-logo.ts        # draw the logo (site and extension icon)
node scripts/render-card.ts        # draw the picture shown when the site's link is shared
node scripts/render-scale.ts docs/scale.png tower castle lighthouse funfair   # draw docs/scale.png
node scripts/render-progress.ts docs/progress.png tower castle bridge   # draw docs/progress.png
npm run build:window     # the macOS window (Swift)
npm run build:window:tauri   # the Windows and Linux window (Rust, Tauri)
npm run test:window      # the window checks itself on screen
npm run test:vscode      # the editor extension, inside a real VS Code
```

The renderer draws every pixel in code; there are no image assets.
`docs/new-kind.md` says how to add a kind of building.
`PLAN.md` records how the project was built and what is still open.

## License

MIT

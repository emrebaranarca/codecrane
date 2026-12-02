// The choices that give a building its character, by name.
//
// A project's fingerprint makes every one of these choices on its own. An
// agent that has read the project can make some of them instead, by name, so
// the building says something about what the project is.
//
// This file is the single list of names. The renderer draws from it, the
// command line validates against it, and the instructions given to agents are
// generated from it. It imports nothing, so both the page and the
// command-line program can load it.

/** What a choice is about. Each key draws its own independent number from the seed. */
export const K = {
  palette: 1,
  rotate: 2,
  window: 3,
  glass: 4,
  roof: 5,
  cornice: 6,
  accent: 7,
  trees: 8,
  extras: 9,
  roofColor: 10,
  trim: 11,
  wingRoof: 12,
  snow: 13,
  stack: 14,
  hut: 15,
} as const;

/**
 * The kinds of building, and what kind of project each one is for. Everything
 * that names or describes a kind (the command line, the agent instructions,
 * the editor extension, the demo) reads it from here.
 */
export const KINDS = {
  tower: {
    label: 'Office tower',
    fits: 'a product with many parts and layers that keeps growing: web and mobile apps, platforms, monorepos',
  },
  cabin: {
    label: 'Mountain lodge',
    fits: 'something small, personal and crafted: a hobby project, a personal site, a small focused app',
  },
  factory: {
    label: 'Factory',
    fits: 'something that processes: backend services, APIs, pipelines, queue workers, compilers, build tooling',
  },
  prefab: {
    label: 'Prefab',
    fits: 'quick and temporary: a handful of scripts, dotfiles, a prototype, an experiment',
  },
  castle: {
    label: 'Castle',
    fits: 'games, and anything that guards: authentication, security, access control',
  },
  library: {
    label: 'Library',
    fits: 'code other people build on: a library, a package, an SDK, a framework',
  },
  datacenter: {
    label: 'Data center',
    fits: 'data and machine learning: models, training, analytics, storage, infrastructure',
  },
  lighthouse: {
    label: 'Lighthouse',
    fits: 'one tool that does one job: a command-line tool, a utility, a monitor, a bot',
  },
  pagoda: {
    label: 'Pagoda',
    fits: 'knowledge, built up in layers: courses, exercises, notes, documentation, algorithms, research',
  },
  windmill: {
    label: 'Windmill',
    fits: 'something that keeps turning by itself: automations, crawlers, watchers, sync',
  },
  dam: {
    label: 'Dam',
    fits: 'something that holds back and lets through: databases, caches, message queues, rate limiters, proxies',
  },
  bridge: {
    label: 'Bridge',
    fits: 'something that joins two sides: integrations, adapters, gateways, bindings, protocols, converters',
  },
  market: {
    label: 'Market hall',
    fits: 'something that sells or trades: shops, checkouts, marketplaces, bookings, orders',
  },
  observatory: {
    label: 'Observatory',
    fits: 'something that looks and finds: search, logging, tracing, observability, data exploration',
  },
  launchpad: {
    label: 'Launch pad',
    fits: 'something that ships: deployment, releases, CI and CD, packaging, a startup about to launch',
  },
  theater: {
    label: 'Theater',
    fits: 'something that puts on a show: video, streaming, animation, creative tools, presentations',
  },
  funfair: {
    label: 'Fun fair',
    fits: 'something made for fun: toys, playgrounds, party apps, jokes, hackathon projects, things for children',
  },
  station: {
    label: 'Train station',
    fits: 'something that moves things or people from place to place: transport, logistics, delivery, maps, travel, routing',
  },
  robot: {
    label: 'Giant robot',
    fits: 'something that acts on its own for someone: AI agents, assistants, chatbots, copilots',
  },
  greenhouse: {
    label: 'Botanical garden',
    fits: 'something that is grown and cared for: starter templates, health and habit apps, food, nature and sustainability',
  },
  airship: {
    label: 'Airship port',
    fits: 'something that carries messages and dispatches: chat, email, notifications, newsletters, webhooks',
  },
  harbor: {
    label: 'Container port',
    fits: 'something that packs, stores and moves cargo: containers, Docker and Kubernetes tooling, registries, uploads, file transfer',
  },
  volcano: {
    label: 'Volcano lab',
    fits: 'something that runs hot: GPU and shader code, simulations, physics, high-performance and real-time computing',
  },
  clocktower: {
    label: 'Clock tower',
    fits: 'something that runs on time: schedulers, cron jobs, calendars, time trackers, reminders, workflows',
  },
  mine: {
    label: 'Crystal mine',
    fits: 'something that digs for value in a heap: scrapers, data mining, extraction pipelines, parsers, log analysis',
  },
  treehouse: {
    label: 'Treehouse village',
    fits: 'something people live in together: communities, forums, social apps, open source clubs, family apps',
  },
  pyramid: {
    label: 'Ancient dig',
    fits: 'something old that is being uncovered or renewed: legacy code, migrations, refactoring, archives, history, emulators',
  },
  jukebox: {
    label: 'Giant jukebox',
    fits: 'something whose main job is making or playing sound: audio players, music, podcasts, speech, synthesizers',
  },
} as const;

export type ArchetypeName = keyof typeof KINDS;

/** Every kind of building, in the order they are offered. */
export const KIND_NAMES = Object.keys(KINDS) as ArchetypeName[];

/** The kinds as a list, one to a line: its name and what kind of project it is for. */
export function describeKinds(indent = ''): string {
  return KIND_NAMES.map((name) => `${indent}- \`${name}\`: ${KINDS[name].fits}.`).join('\n');
}

/** The kinds in a sentence: "tower, cabin or prefab". */
export function kindsInWords(): string {
  return `${KIND_NAMES.slice(0, -1).join(', ')} or ${KIND_NAMES[KIND_NAMES.length - 1]}`;
}

interface Option {
  name: string;
  /** What kind of project it suits, where that helps in choosing. */
  fits?: string;
}

interface Field {
  /** Which of the fingerprint's choices this field decides. */
  key: number;
  options: readonly Option[];
}

/** Options that need no hint, keeping each name as its own type. */
const names = <const N extends string[]>(...list: N) =>
  list.map((name) => ({ name })) as { [I in keyof N]: { name: N[I] } };

export const CATALOG = {
  tower: {
    palette: {
      key: K.palette,
      options: [
        { name: 'warm stone', fits: 'established, general-purpose products' },
        { name: 'steel', fits: 'infrastructure, platforms, developer tools' },
        { name: 'brick', fits: 'long-lived, dependable systems' },
        { name: 'pastel', fits: 'playful consumer apps, games, creative tools' },
        { name: 'graphite', fits: 'serious, technical, low-level work' },
        { name: 'terracotta', fits: 'content, publishing, community' },
        { name: 'sea glass', fits: 'health, wellbeing, calm products' },
        { name: 'rose', fits: 'social, lifestyle, design' },
        { name: 'olive', fits: 'science, data, research' },
        { name: 'ivory and gold', fits: 'finance, commerce, premium products' },
        { name: 'midnight', fits: 'security, payments, anything that must be trusted' },
        { name: 'lilac', fits: 'AI, experimental, forward-looking work' },
      ],
    },
    glass: { key: K.glass, options: names('navy', 'teal', 'bronze', 'smoke', 'emerald', 'plum') },
    windows: { key: K.window, options: names('punched', 'ribbon', 'tall', 'paired', 'grid') },
    roof: { key: K.roof, options: names('flat', 'stepped', 'pyramid', 'garden', 'water tank', 'helipad') },
  },
  cabin: {
    palette: {
      key: K.palette,
      options: [
        { name: 'warm brown', fits: 'a classic, well-kept library or tool' },
        { name: 'light pine', fits: 'something new and light' },
        { name: 'walnut', fits: 'something old, deep and carefully made' },
        { name: 'whitewash', fits: 'minimal, clean, simple' },
        { name: 'red barn', fits: 'bold, opinionated, energetic' },
        { name: 'weathered gray', fits: 'a quiet utility that has been around' },
        { name: 'honey', fits: 'friendly, welcoming, for beginners' },
        { name: 'forest green', fits: 'nature, sustainability, outdoors' },
      ],
    },
    roof: { key: K.roofColor, options: names('red', 'green', 'slate blue', 'brown', 'gray', 'navy', 'terracotta', 'charcoal') },
    shutters: { key: K.window, options: names('teal', 'red', 'navy', 'forest', 'mustard', 'white') },
  },
  factory: {
    palette: {
      key: K.palette,
      options: [
        { name: 'red brick', fits: 'a traditional backend, dependable and plain' },
        { name: 'yellow brick', fits: 'data processing, ETL, reporting' },
        { name: 'concrete', fits: 'infrastructure, plumbing, glue' },
        { name: 'dark brick', fits: 'heavy, old, critical systems' },
        { name: 'painted blue', fits: 'APIs and services other teams build on' },
        { name: 'green steel', fits: 'pipelines, automation, CI' },
        { name: 'white', fits: 'clean, modern, well-tested services' },
        { name: 'orange', fits: 'build tools, compilers, generators' },
      ],
    },
    roof: { key: K.roofColor, options: names('slate', 'teal', 'rust', 'light', 'dark') },
  },
  prefab: {
    palette: {
      key: K.palette,
      options: [
        { name: 'site office', fits: 'everyday scripts and helpers' },
        { name: 'construction', fits: 'scaffolding, setup, migration scripts' },
        { name: 'pastel', fits: 'a toy, a demo, something for fun' },
        { name: 'shipping yard', fits: 'deployment, packaging, release scripts' },
        { name: 'all white', fits: 'a clean prototype' },
        { name: 'teal', fits: 'data wrangling, notebooks' },
        { name: 'red', fits: 'a quick fix, something urgent' },
        { name: 'sunny', fits: 'a hackathon project, an experiment' },
        { name: 'navy and white', fits: 'dotfiles, configuration' },
        { name: 'olive', fits: 'ops, maintenance, cron jobs' },
      ],
    },
    stripe: { key: K.trim, options: names('none', 'white', 'red', 'navy', 'sand', 'black', 'orange') },
  },
  castle: {
    palette: {
      key: K.palette,
      options: [
        { name: 'gray stone', fits: 'a classic: role-playing games, strategy, anything medieval' },
        { name: 'sandstone', fits: 'adventure and exploration games, desert or ancient settings' },
        { name: 'basalt', fits: 'security tooling, hardening, anything that expects to be attacked' },
        { name: 'white marble', fits: 'identity and sign-in: clean, official, trusted' },
        { name: 'red sandstone', fits: 'action games, combat, competitive play' },
        { name: 'mossy', fits: 'an old, well-defended codebase that has stood for years' },
        { name: 'ice', fits: 'puzzle games, calm or wintry worlds' },
        { name: 'obsidian', fits: 'dark fantasy, horror, cryptography and secrets' },
      ],
    },
    roof: { key: K.roofColor, options: names('blue', 'red', 'green', 'purple', 'gold', 'charcoal') },
    flag: { key: K.accent, options: names('red', 'blue', 'gold', 'green', 'white', 'purple') },
  },
  library: {
    palette: {
      key: K.palette,
      options: [
        { name: 'marble', fits: 'a standard, foundational library that many projects depend on' },
        { name: 'limestone', fits: 'a general-purpose utility library' },
        { name: 'sandstone', fits: 'a warm, approachable library with good documentation' },
        { name: 'granite', fits: 'low-level, performance-critical code' },
        { name: 'red brick', fits: 'a long-established, conservative package' },
        { name: 'rose marble', fits: 'UI components, design systems' },
        { name: 'green stone', fits: 'science, mathematics, numerical code' },
        { name: 'black and gold', fits: 'a framework: opinionated, structural, the thing others are built inside' },
      ],
    },
    roof: { key: K.roofColor, options: names('copper', 'terracotta', 'slate', 'lead', 'gold') },
  },
  datacenter: {
    palette: {
      key: K.palette,
      options: [
        { name: 'white', fits: 'modern machine learning: training, models, inference' },
        { name: 'gray', fits: 'storage, backups, archives' },
        { name: 'black', fits: 'high-performance computing, GPUs, heavy number crunching' },
        { name: 'navy', fits: 'databases and data warehouses' },
        { name: 'sand', fits: 'analytics, reporting, dashboards' },
        { name: 'green', fits: 'infrastructure as code, cloud, orchestration' },
        { name: 'orange', fits: 'streaming data, events, real-time systems' },
        { name: 'two tone', fits: 'a data platform that does a bit of everything' },
      ],
    },
    lights: { key: K.accent, options: names('green', 'blue', 'amber', 'magenta', 'cyan', 'white') },
  },
  lighthouse: {
    palette: {
      key: K.palette,
      options: [
        { name: 'red bands', fits: 'a classic command-line tool' },
        { name: 'black bands', fits: 'a monitor or watchdog: something that keeps an eye out' },
        { name: 'blue bands', fits: 'a network or API client' },
        { name: 'yellow bands', fits: 'a linter, a checker, something that warns' },
        { name: 'brick', fits: 'an old, trusted utility' },
        { name: 'plain white', fits: 'a small, minimal tool' },
        { name: 'green bands', fits: 'a bot or an automation that runs on its own' },
        { name: 'orange bands', fits: 'a developer tool: a generator, a formatter, a helper' },
      ],
    },
    roof: { key: K.roofColor, options: names('red', 'black', 'green', 'blue', 'copper') },
  },
  pagoda: {
    palette: {
      key: K.palette,
      options: [
        { name: 'vermilion', fits: 'a classic: a course or a guide many people follow' },
        { name: 'dark timber', fits: 'deep, serious material: theory, papers, research' },
        { name: 'natural wood', fits: 'personal notes, a knowledge garden' },
        { name: 'white and black', fits: 'algorithms, puzzles, clean and exact code' },
        { name: 'jade', fits: 'languages and translation' },
        { name: 'indigo', fits: 'mathematics, physics, simulation' },
        { name: 'plum', fits: 'creative coding, music, art' },
        { name: 'golden', fits: 'a celebrated reference, a showcase' },
      ],
    },
    roof: { key: K.roofColor, options: names('slate', 'green', 'blue', 'brown', 'black', 'gold') },
    trees: { key: K.snow, options: names('blossom', 'green', 'autumn') },
  },
  windmill: {
    palette: {
      key: K.palette,
      options: [
        { name: 'whitewash', fits: 'a simple, dependable scheduler' },
        { name: 'red brick', fits: 'long-running jobs that have worked for years' },
        { name: 'dark timber', fits: 'crawlers, scrapers, anything that gathers' },
        { name: 'green timber', fits: 'home automation, energy, the outdoors' },
        { name: 'field stone', fits: 'backups, maintenance, housekeeping' },
        { name: 'sky blue', fits: 'sync and cloud jobs' },
        { name: 'yellow', fits: 'notifications, reminders, newsletters' },
        { name: 'rust', fits: 'workflow engines, heavy automation' },
      ],
    },
    sails: { key: K.accent, options: names('white', 'red', 'blue', 'cream', 'green', 'striped') },
    roof: { key: K.roofColor, options: names('brown', 'black', 'red', 'green', 'copper') },
  },
  dam: {
    palette: {
      key: K.palette,
      options: [
        { name: 'concrete', fits: 'a general database or storage layer' },
        { name: 'pale concrete', fits: 'a cache: light, fast, close at hand' },
        { name: 'dark concrete', fits: 'a storage engine, low-level and fast' },
        { name: 'granite', fits: 'durability first: ledgers, logs, archives' },
        { name: 'sandstone', fits: 'data lakes and warehouses' },
        { name: 'red rock', fits: 'rate limiting, load shedding, protection' },
        { name: 'green stone', fits: 'message queues, events, streams' },
        { name: 'blue gray', fits: 'proxies, load balancers, networking' },
      ],
    },
    gates: { key: K.accent, options: names('red', 'yellow', 'blue', 'green', 'white', 'orange') },
  },
  bridge: {
    palette: {
      key: K.palette,
      options: [
        { name: 'international orange', fits: 'a bold, central integration everything crosses' },
        { name: 'steel gray', fits: 'a protocol or a driver: plain and strong' },
        { name: 'white', fits: 'a modern API gateway' },
        { name: 'sea green', fits: 'language bindings and wrappers' },
        { name: 'stone', fits: 'compatibility layers, support for older systems' },
        { name: 'navy', fits: 'payments, banking, business integrations' },
        { name: 'brick', fits: 'migrations: from an old system to a new one' },
        { name: 'black', fits: 'networking, tunnels, remote access' },
      ],
    },
    cables: { key: K.accent, options: names('matching', 'white', 'steel', 'red', 'gold') },
  },
  market: {
    palette: {
      key: K.palette,
      options: [
        { name: 'red brick', fits: 'a solid, general shop' },
        { name: 'cream', fits: 'food, groceries, restaurants' },
        { name: 'green iron', fits: 'plants, crafts, second-hand goods' },
        { name: 'blue iron', fits: 'tickets, travel, bookings' },
        { name: 'terracotta', fits: 'a marketplace with many sellers' },
        { name: 'rose', fits: 'fashion, beauty, gifts' },
        { name: 'white', fits: 'a checkout or a payment page: clean and quick' },
        { name: 'dark iron', fits: 'auctions, trading, wholesale' },
      ],
    },
    awnings: { key: K.accent, options: names('red', 'blue', 'green', 'yellow', 'orange', 'mixed') },
    roof: { key: K.roof, options: names('glass vault', 'glass gable', 'clock tower') },
  },
  observatory: {
    palette: {
      key: K.palette,
      options: [
        { name: 'white', fits: 'metrics, monitoring, dashboards for running systems' },
        { name: 'pale stone', fits: 'search over documents and knowledge' },
        { name: 'red brick', fits: 'logs and audit trails' },
        { name: 'gray', fits: 'tracing, profiling, debugging' },
        { name: 'navy', fits: 'astronomy, space, physics' },
        { name: 'sand', fits: 'maps, location, the physical world' },
        { name: 'green', fits: 'nature, climate, biology' },
        { name: 'plum', fits: 'recommendations, discovery' },
      ],
    },
    dome: { key: K.roofColor, options: names('white', 'silver', 'copper', 'gold', 'blue', 'dark') },
  },
  launchpad: {
    palette: {
      key: K.palette,
      options: [
        { name: 'white and black', fits: 'a release pipeline: careful, step by step' },
        { name: 'white and red', fits: 'a product close to launch' },
        { name: 'orange tank', fits: 'heavy deployments, large infrastructure' },
        { name: 'silver', fits: 'fast, frequent releases' },
        { name: 'blue and white', fits: 'cloud deployment' },
        { name: 'yellow and black', fits: 'packaging, installers, build artifacts' },
        { name: 'green and white', fits: 'rollouts guarded by tests and checks' },
        { name: 'checkered red', fits: 'a playful side project with big plans' },
      ],
    },
    tower: { key: K.accent, options: names('red', 'gray', 'yellow', 'white', 'blue') },
  },
  theater: {
    palette: {
      key: K.palette,
      options: [
        { name: 'cream', fits: 'film and video' },
        { name: 'midnight', fits: 'streaming, live events' },
        { name: 'coral', fits: 'social apps, communities' },
        { name: 'mint', fits: 'animation, cartoons, things for children' },
        { name: 'red brick', fits: 'theater, stories, podcasts' },
        { name: 'sky', fits: 'photography, image tools' },
        { name: 'violet', fits: 'music, audio, synthesizers' },
        { name: 'sunset', fits: 'creative tools, generative art' },
      ],
    },
    neon: { key: K.accent, options: names('pink', 'cyan', 'yellow', 'green', 'red', 'white') },
  },
  funfair: {
    palette: {
      key: K.palette,
      options: [
        { name: 'classic', fits: 'plain fun for everyone' },
        { name: 'candy', fits: 'things for children' },
        { name: 'neon', fits: 'party apps, creative coding, demos' },
        { name: 'seaside', fits: 'holidays, travel, summer projects' },
        { name: 'autumn', fits: 'board games, quizzes, puzzles' },
        { name: 'mint', fits: 'a small, kind toy' },
        { name: 'royal', fits: 'magic, stories, make-believe' },
        { name: 'midnight', fits: 'a hackathon project written at night' },
      ],
    },
    wheel: { key: K.roof, options: names('classic', 'star', 'rainbow') },
    coaster: { key: K.accent, options: names('red', 'blue', 'yellow', 'green', 'purple', 'white') },
  },
  station: {
    palette: {
      key: K.palette,
      options: [
        { name: 'red brick', fits: 'historic rail networks, heavy logistics, dependable freight' },
        { name: 'sandstone', fits: 'grand passenger terminals, travel, booking, maps' },
        { name: 'cream', fits: 'routing, navigation, passenger transit' },
        { name: 'slate', fits: 'dispatchers, fleets, freight, industrial transport' },
        { name: 'green iron', fits: 'regional transit, commuter lines, schedules' },
        { name: 'terracotta', fits: 'tourism, coastal routes, delivery services' },
        { name: 'white', fits: 'modern high-speed transit, parcel tracking, couriers' },
        { name: 'navy', fits: 'night express, intermodal shipping, port logistics' },
      ],
    },
    train: { key: K.accent, options: names('steam', 'red commuter', 'high-speed', 'freight') },
    roof: { key: K.roofColor, options: names('slate', 'copper', 'glass', 'red', 'dark') },
  },
  robot: {
    palette: {
      key: K.palette,
      options: [
        { name: 'classic', fits: 'general-purpose AI assistants and helpful agents' },
        { name: 'retro', fits: 'friendly chatbots, companions, and conversational apps' },
        { name: 'industrial', fits: 'autonomous workers, task runners, and coding agents' },
        { name: 'stealth', fits: 'background agents, daemons, and silent copilots' },
        { name: 'arctic', fits: 'research assistants, planners, and reasoning engines' },
        { name: 'crimson', fits: 'adversarial testers, red-team bots, and guard agents' },
        { name: 'forest', fits: 'monitoring agents, field bots, and steady helpers' },
        { name: 'cosmic', fits: 'multi-agent orchestrators and experimental AI' },
      ],
    },
    eyes: { key: K.accent, options: names('cyan', 'amber', 'green', 'red', 'pink', 'white') },
    head: { key: K.roof, options: names('box', 'dome', 'visor', 'horned') },
  },
  greenhouse: {
    palette: {
      key: K.palette,
      options: [
        { name: 'white iron', fits: 'a classic Victorian conservatory or starter template' },
        { name: 'verdigris', fits: 'nature, ecology, and sustainability projects' },
        { name: 'forest green', fits: 'habit trackers, wellness, and steady daily growth' },
        { name: 'red brick', fits: 'food, farming, recipes, and kitchen gardens' },
        { name: 'pale stone', fits: 'documentation, curated collections, and reference guides' },
        { name: 'sky blue', fits: 'clean air, water, weather, and outdoor apps' },
        { name: 'charcoal', fits: 'urban farming, hydroponics, and controlled environments' },
        { name: 'terracotta', fits: 'arid gardens, succulents, and resilient systems' },
      ],
    },
    plants: { key: K.accent, options: names('palms', 'flowers', 'cactus', 'jungle', 'ferns', 'orchids') },
    flowers: { key: K.trim, options: names('mixed', 'rose', 'sunflower', 'lavender', 'tulip', 'white') },
  },
  airship: {
    palette: {
      key: K.palette,
      options: [
        { name: 'art deco limestone', fits: 'a structured messaging hub: email, newsletters, scheduled dispatches' },
        { name: 'imperial cream', fits: 'high-volume notifications and broadcast alerts' },
        { name: 'transatlantic navy', fits: 'real-time chat, WebSockets, live channels' },
        { name: 'terracotta post', fits: 'webhooks, event delivery, outbound queues' },
        { name: 'zeppelin silver', fits: 'fast pub/sub brokers and lightweight relays' },
        { name: 'verdigris copper', fits: 'long-lived connections, mail servers, SMTP and IMAP' },
        { name: 'ochre terminal', fits: 'multi-channel routing and message gateways' },
        { name: 'midnight beacon', fits: 'push notifications, background workers, status alerts' },
      ],
    },
    airship: { key: K.accent, options: names('silver', 'crimson', 'navy', 'gold', 'emerald', 'ivory', 'copper') },
  },
  harbor: {
    palette: {
      key: K.palette,
      options: [
        { name: 'ocean blue', fits: 'a container registry or platform with steady, high-volume traffic' },
        { name: 'carmine red', fits: 'a fast file-transfer or upload pipeline' },
        { name: 'evergreen', fits: 'container orchestration and cluster tooling' },
        { name: 'sunset orange', fits: 'package distribution and build artifacts' },
        { name: 'deep navy', fits: 'heavy object storage and backup archives' },
        { name: 'harbor mix', fits: 'a multi-service hub carrying mixed workloads' },
        { name: 'arctic white', fits: 'immutable images and cold artifact storage' },
        { name: 'oxide rust', fits: 'low-level sync engines and raw data transport' },
      ],
    },
    ship: { key: K.accent, options: names('red', 'black', 'blue', 'green', 'gray') },
    gantry: { key: K.roofColor, options: names('red', 'blue', 'teal', 'orange', 'white') },
  },
  volcano: {
    palette: {
      key: K.palette,
      options: [
        { name: 'basalt', fits: 'GPU kernels, compute shaders, parallel compute' },
        { name: 'obsidian', fits: 'real-time engines, renderers, frame-critical loops' },
        { name: 'scoria', fits: 'physics simulations, fluid and particle solvers' },
        { name: 'ash', fits: 'compilers, optimizers, low-level systems code' },
        { name: 'pumice', fits: 'scientific computing, numerical methods, modeling' },
        { name: 'tuff', fits: 'acoustics, signal processing, DSP pipelines' },
        { name: 'slate', fits: 'distributed compute, clusters, HPC schedulers' },
        { name: 'mossy stone', fits: 'climate, earth, and environmental simulations' },
      ],
    },
    lava: { key: K.accent, options: names('orange', 'blue', 'green', 'violet', 'gold') },
    island: { key: K.hut, options: names('tropical', 'dark rock', 'atoll', 'ash field') },
  },
  clocktower: {
    palette: {
      key: K.palette,
      options: [
        { name: 'limestone', fits: 'shared calendars and appointment booking' },
        { name: 'brick', fits: 'cron jobs and recurring maintenance' },
        { name: 'sage', fits: 'personal reminders and routines' },
        { name: 'slate', fits: 'job schedulers and workflow engines' },
        { name: 'rose', fits: 'anniversaries and event countdowns' },
        { name: 'ochre', fits: 'timesheets and project time tracking' },
        { name: 'granite', fits: 'shift planning and duty rosters' },
        { name: 'ivory', fits: 'meeting planners and timetable tools' },
      ],
    },
    dial: { key: K.accent, options: names('porcelain', 'midnight', 'jade', 'burgundy', 'honey') },
    top: { key: K.roof, options: names('spire', 'dome', 'open belfry', 'stepped') },
  },
  mine: {
    palette: {
      key: K.palette,
      options: [
        { name: 'granite', fits: 'general-purpose extraction pipelines' },
        { name: 'shale', fits: 'layered logs and event streams' },
        { name: 'sandstone', fits: 'scrapers for public archives and catalogs' },
        { name: 'copper rock', fits: 'mining patterns and relationships from data' },
        { name: 'chalk', fits: 'document parsing and text extraction' },
        { name: 'ironstone', fits: 'high-volume batch extraction and normalization' },
        { name: 'greenstone', fits: 'extracting records from environmental datasets' },
        { name: 'gneiss', fits: 'ETL across heterogeneous sources' },
      ],
    },
    crystal: { key: K.accent, options: names('cyan', 'amethyst', 'emerald', 'amber', 'rose', 'sapphire') },
    headframe: { key: K.roofColor, options: names('timber', 'steel', 'red') },
  },
  treehouse: {
    palette: {
      key: K.palette,
      options: [
        { name: 'oak', fits: 'a neighborhood forum or community hub' },
        { name: 'cedar', fits: 'an open source club or contributor community' },
        { name: 'birch', fits: 'a shared space for families and relatives' },
        { name: 'redwood', fits: 'a social app for a large community' },
        { name: 'walnut', fits: 'a small private group or hobby club' },
        { name: 'chestnut', fits: 'a cooperative game for children' },
        { name: 'willow', fits: 'a peer support or mutual aid community' },
        { name: 'ironwood', fits: 'a long-running volunteer community' },
      ],
    },
    leaves: { key: K.accent, options: names('summer', 'autumn', 'blossom', 'spruce', 'golden', 'moonlit') },
    lights: { key: K.trim, options: names('amber', 'mint', 'rose', 'ice') },
  },
  pyramid: {
    palette: {
      key: K.palette,
      options: [
        { name: 'sandstone', fits: 'uncovering a legacy codebase' },
        { name: 'ochre', fits: 'renewing old interfaces' },
        { name: 'terracotta', fits: 'reviving historical software' },
        { name: 'limestone', fits: 'cataloging historical records' },
        { name: 'rose stone', fits: 'untangling accumulated code' },
        { name: 'mossy stone', fits: 'incremental modernization' },
        { name: 'slate', fits: 'preserving old platforms through emulation' },
        { name: 'travertine', fits: 'restoring access to old data' },
      ],
    },
    glyphs: { key: K.accent, options: names('amber', 'cyan', 'jade', 'violet', 'rose') },
    land: { key: K.hut, options: names('desert', 'jungle', 'snow', 'savanna') },
  },
  jukebox: {
    palette: {
      key: K.palette,
      options: [
        { name: 'cherry', fits: 'record players and music libraries' },
        { name: 'seafoam', fits: 'ambient audio and soundscapes' },
        { name: 'butterscotch', fits: 'podcasts and spoken stories' },
        { name: 'bubblegum', fits: 'playful music makers and beat pads' },
        { name: 'cobalt', fits: 'synthesizers and sequencing tools' },
        { name: 'plum', fits: 'sound design and experimental instruments' },
        { name: 'ivory', fits: 'piano and notation tools' },
        { name: 'walnut', fits: 'acoustic instruments and recording tools' },
      ],
    },
    tubes: { key: K.accent, options: names('strawberry', 'ice blue', 'amber', 'mint', 'ultraviolet') },
    record: { key: K.glass, options: names('tomato', 'lemon', 'turquoise', 'lavender', 'cream') },
  },
} as const satisfies Record<ArchetypeName, Record<string, Field>>;

/** The names of a field's options, as a type. */
export type Names<F extends { options: readonly { name: string }[] }> = F['options'][number]['name'];

/**
 * Values for a field's options, laid out in the catalog's order:
 * `inOrder(field)({ name: value, ... })`. The type makes sure every option is
 * given a value and nothing else is.
 */
export function inOrder<F extends { options: readonly { name: string }[] }>(field: F) {
  return <T>(values: Record<Names<F>, T>): T[] => field.options.map((o) => (values as Record<string, T>)[o.name]);
}

/** A style: field names and the option chosen for each. */
export type Style = Record<string, string>;

const fields = (type: ArchetypeName): Record<string, Field> => CATALOG[type];

/** The parts of a style that are real for this kind of building. Anything else is dropped. */
export function cleanStyle(type: ArchetypeName, style: unknown): Style {
  const out: Style = {};
  if (typeof style !== 'object' || style === null) return out;
  for (const [field, value] of Object.entries(style)) {
    const known = fields(type)[field];
    if (known !== undefined && typeof value === 'string' && known.options.some((o) => o.name === value)) {
      out[field] = value;
    }
  }
  return out;
}

/** Why a style cannot be used for this kind of building, or null if it can. */
export function styleProblem(type: ArchetypeName, style: Style): string | null {
  for (const [field, value] of Object.entries(style)) {
    const known = fields(type)[field];
    if (known === undefined) {
      return `a ${type} has no "${field}" to choose. It has: ${Object.keys(fields(type)).join(', ')}.`;
    }
    if (!known.options.some((o) => o.name === value)) {
      return `"${value}" is not a ${field} for a ${type}. Choose one of: ${known.options.map((o) => o.name).join(', ')}.`;
    }
  }
  return null;
}

/** The fingerprint choices a style fixes: which choice, and which option by position. */
export function overridesFor(type: ArchetypeName, style: Style): Map<number, number> {
  const out = new Map<number, number>();
  for (const [field, value] of Object.entries(cleanStyle(type, style))) {
    const known = fields(type)[field];
    out.set(known.key, known.options.findIndex((o) => o.name === value));
  }
  return out;
}

/** The options for one kind of building, as text an agent or a person can choose from. */
export function describeOptions(type: ArchetypeName): string {
  const lines: string[] = [];
  for (const [field, { options }] of Object.entries(fields(type))) {
    if (options.some((o) => o.fits !== undefined)) {
      lines.push(`${field}:`);
      for (const o of options) lines.push(`  ${o.name}${o.fits === undefined ? '' : ` - ${o.fits}`}`);
    } else {
      lines.push(`${field}: ${options.map((o) => o.name).join(', ')}`);
    }
  }
  return lines.join('\n');
}

// For having a new kind of building written by a chat that cannot see the
// project. Packs everything it needs into one file, and puts its answer in place.
//
//   node scripts/kind-by-chat.ts pack robot funfair launchpad   workshop/robot.md, with two finished kinds as examples
//   node scripts/kind-by-chat.ts apply robot answer.txt         writes the answer into the source files
//
// The brief comes from docs/ideas/<kind>.md. The workshop folder is not in git.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const read = (path: string): string => readFileSync(path, 'utf8');
const SECTIONS = ['KINDS', 'CATALOG', 'GALLERY', 'SHOWCASE', 'ARCH'] as const;
type Section = (typeof SECTIONS)[number];

const SHARED = [
  'src/site/archetype.ts',
  'src/engine/pixels.ts',
  'src/engine/hash.ts',
  'src/site/shapes.ts',
  'src/site/palette.ts',
  'src/site/traits.ts',
  'src/site/draw-ground.ts',
  'src/site/draw-props.ts',
  'src/site/draw-mass.ts',
];

const HOW = (kind: string): string => `# Your task

You are writing one new kind of building for a program that draws a codebase as
a pixel-art construction site. Everything you need is in this file: the brief,
the guide, the shared code, and finished kinds to learn from. The attached
picture, if there is one, shows the finished kinds.

You cannot run anything here, so these take the place of the guide's "The files
you change", "Check it" and "Say when done":

- Answer with **one code block and nothing else**: the whole answer, complete,
  no omissions, no "rest stays the same". Every later answer is complete too.
- The code block has these five parts, each after its marker line, in this order:

\`\`\`
//// KINDS
  ${kind}: {
    label: '...',
    fits: '...',
  },
//// CATALOG
  ${kind}: {
    palette: { key: K.palette, options: [ { name: '...', fits: '...' }, ... 8 of them ] },
    other: { key: K.accent, options: names('...', '...') },
  },
//// GALLERY
  {
    type: '${kind}',
    height: 260,
    modules: [
      { name: '...', files: 12, loc: 1700 },
      ... 2 or 3 of them
    ],
  },
//// SHOWCASE
  ${kind}: { seed: 5, folders: [1900, 900, 500], active: true, style: { palette: '...' } },
//// ARCH
... the whole of src/site/arch/${kind}.ts
\`\`\`

- The compiler is strict: no unused imports, variables or parameters (start an
  unused parameter's name with _), no implicit any. Import only what is shown to
  exist below.
- Keep \`src/site/arch/${kind}.ts\` under 450 lines.
- Before you answer, work through these by hand: the smallest building (main
  building 9 x 9, one floor, no wings), the largest (24 x 24, every floor, four
  wings), and a floor half built. Check that nothing floats, that nothing
  reaches past the plot's bounds, and that wings do not hide what matters.

Footprints: the main building is a square with its back corner at (0, 0), 9 to
24 units wide in steps of 3. Wings are 6 or 9 deep and 6 or more long. Slots 1
and 3 lean on its left face (y = width), slots 2 and 4 on its right face
(x = width). Bounds reach from x = -4 to the last wing + 9, and from about
y = -10 to the last wing + 10. The crane's mast stands at x = 1, y = -5.
`;

function pack(kind: string, examples: string[]): void {
  const catalog = read('src/site/catalog.ts');
  const entry = (name: string, from: number): string => {
    const start = catalog.indexOf(`\n  ${name}: {`, from);
    return catalog.slice(start, catalog.indexOf('\n  },', start) + 5);
  };
  const choices = catalog.indexOf('export const CATALOG');
  const keys = catalog.slice(catalog.indexOf('/** What a choice is about'), catalog.indexOf('export type ArchetypeName'));
  const file = (path: string): string => `## ${path}\n\n\`\`\`ts\n${read(path).trimEnd()}\n\`\`\`\n`;
  const brief = read(`docs/ideas/${kind}.md`)
    .replace(/^Read docs.*\n/, '')
    .replace(/\nWork on your own.*\n?$/, '');
  const out = [
    HOW(kind),
    `# The brief\n${brief}`,
    read('docs/new-kind.md').replace(/^# /, '# The guide: ').trimEnd() + '\n',
    '# The shared code\n',
    ...SHARED.map(file),
    `## From src/site/catalog.ts\n\n\`\`\`ts\n${keys.trimEnd()}\n\n// In CATALOG:${examples.map((e) => entry(e, choices)).join('')}\n\`\`\`\n`,
    '# Finished kinds\n',
    ...examples.map((e) => file(`src/site/arch/${e}.ts`)),
  ].join('\n');
  mkdirSync('workshop', { recursive: true });
  writeFileSync(`workshop/${kind}.md`, out);
  console.log(`workshop/${kind}.md: ${Math.round(out.length / 1024)} KB`);
}

function insert(path: string, before: string, text: string): void {
  const source = read(path);
  const at = source.indexOf(before);
  if (at < 0 || source.indexOf(before, at + 1) >= 0) throw new Error(`${path}: cannot find the one place to insert at`);
  writeFileSync(path, source.slice(0, at) + text + source.slice(at));
}

function apply(kind: string, answer: string): void {
  if (existsSync(`src/site/arch/${kind}.ts`)) throw new Error(`There is a ${kind} already.`);
  const lines = read(answer)
    .replace(/\r/g, '')
    .split('\n')
    .filter((l) => !l.startsWith('```'));
  const parts = new Map<Section, string>();
  for (const name of SECTIONS) {
    const start = lines.findIndex((l) => l.trim() === `//// ${name}`);
    if (start < 0) throw new Error(`The answer has no ${name} part.`);
    const length = lines.slice(start + 1).findIndex((l) => l.startsWith('//// '));
    const body = lines.slice(start + 1, length < 0 ? undefined : start + 1 + length);
    parts.set(name, `${body.join('\n').trim()}\n`);
  }
  const part = (name: Section): string => parts.get(name)!;
  insert('src/site/catalog.ts', '} as const;\n\nexport type ArchetypeName', `  ${part('KINDS')}`);
  insert('src/site/catalog.ts', '} as const satisfies Record<ArchetypeName', `  ${part('CATALOG')}`);
  insert('src/demo/gallery.ts', '];\n\nconst NAMES', `  ${part('GALLERY')}`);
  insert('scripts/render-buildings.ts', '};\n\nconst ICON', `  ${part('SHOWCASE')}`);
  insert('src/site/arch/index.ts', "import { tower }", `import { ${kind} } from './${kind}';\n`);
  const index = read('src/site/arch/index.ts');
  writeFileSync('src/site/arch/index.ts', index.replace(/\n\};\s*$/, `\n  ${kind},\n};\n`));
  writeFileSync(`src/site/arch/${kind}.ts`, part('ARCH'));
  console.log(`${kind} is in place. Now: npx tsc --noEmit && npm test && node scripts/render-buildings.ts`);
}

const [command, kind, ...rest] = process.argv.slice(2);
if (!/^[a-z]+$/.test(kind ?? '') || rest.length === 0 || (command !== 'pack' && command !== 'apply')) {
  console.error('Usage: kind-by-chat.ts pack <kind> <example>...  or  kind-by-chat.ts apply <kind> <answer file>');
  process.exit(1);
}
if (command === 'pack') pack(kind, rest);
else apply(kind, rest[0]);

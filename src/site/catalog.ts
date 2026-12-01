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

export type ArchetypeName = 'tower' | 'cabin' | 'factory' | 'prefab';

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

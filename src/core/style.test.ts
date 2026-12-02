import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import {
  CATALOG,
  K,
  KINDS,
  KIND_NAMES,
  cleanStyle,
  describeKinds,
  describeOptions,
  inOrder,
  kindsInWords,
  overridesFor,
  styleProblem,
} from '../site/catalog.ts';
import { ARCHETYPE_IDS, parseBlueprint, readBlueprint, writeBlueprint } from './blueprint.ts';
import { NOTE, SKILL } from './init.ts';
import { type SiteState, startServer } from './server.ts';

describe('the catalog of choices', () => {
  test('every field of every building has options with distinct names', () => {
    for (const [type, fields] of Object.entries(CATALOG)) {
      for (const [field, { options }] of Object.entries(fields)) {
        const names = options.map((o: { name: string }) => o.name);
        assert.ok(names.length >= 2, `${type}.${field}`);
        assert.equal(new Set(names).size, names.length, `${type}.${field} repeats a name`);
      }
    }
  });

  test('every building has a palette, and every palette says what it suits', () => {
    for (const [type, fields] of Object.entries(CATALOG)) {
      const palette = (fields as Record<string, { key: number; options: readonly { fits?: string }[] }>).palette;
      assert.equal(palette.key, K.palette, type);
      for (const o of palette.options) assert.ok(o.fits !== undefined && o.fits.length > 0, type);
    }
  });

  test('no two fields of one building decide the same thing', () => {
    for (const [type, fields] of Object.entries(CATALOG)) {
      const keys = Object.values(fields).map((f: { key: number }) => f.key);
      assert.equal(new Set(keys).size, keys.length, type);
    }
  });

  test('values are laid out in the catalog order, whatever order they are written in', () => {
    const values = inOrder(CATALOG.tower.roof)({
      helipad: 'h',
      flat: 'f',
      'water tank': 'w',
      garden: 'g',
      pyramid: 'p',
      stepped: 's',
    });
    assert.deepEqual(values, ['f', 's', 'p', 'g', 'w', 'h']);
  });

  test('a style keeps what is real for the building and drops the rest', () => {
    assert.deepEqual(
      cleanStyle('tower', { palette: 'midnight', roof: 'helipad', shutters: 'red', windows: 'round', extra: 3 }),
      { palette: 'midnight', roof: 'helipad' },
    );
    assert.deepEqual(cleanStyle('cabin', { shutters: 'red', roof: 'helipad' }), { shutters: 'red' });
    for (const junk of [null, undefined, 'x', 3, []]) assert.deepEqual(cleanStyle('tower', junk), {});
  });

  test('a style that cannot be used says why, and what can be', () => {
    assert.equal(styleProblem('tower', { palette: 'midnight', roof: 'garden' }), null);
    assert.match(styleProblem('tower', { shutters: 'red' }) ?? '', /no "shutters".*palette, glass, windows, roof/);
    assert.match(styleProblem('cabin', { roof: 'helipad' }) ?? '', /"helipad" is not a roof for a cabin.*slate blue/);
  });

  test('a style fixes the matching choices by position', () => {
    const fixed = overridesFor('tower', { palette: 'midnight', roof: 'helipad', windows: 'nope' });
    assert.equal(fixed.get(K.palette), 10);
    assert.equal(fixed.get(K.roof), 5);
    assert.equal(fixed.has(K.window), false);
    assert.equal(overridesFor('cabin', { roof: 'navy' }).get(K.roofColor), 5);
  });

  test('the options are described with a hint where one helps', () => {
    const text = describeOptions('tower');
    assert.match(text, /^palette:\n  warm stone - established/);
    assert.match(text, /\n  midnight - security, payments/);
    assert.match(text, /\nroof: flat, stepped, pyramid, garden, water tank, helipad$/);
  });
});

describe('the kinds of building', () => {
  test('every kind has choices, and every set of choices belongs to a kind', () => {
    assert.deepEqual(Object.keys(CATALOG), KIND_NAMES);
    assert.deepEqual(ARCHETYPE_IDS, KIND_NAMES);
    assert.equal(KIND_NAMES.length, 17);
  });

  test('every kind says what it is and what kind of project it is for', () => {
    for (const name of KIND_NAMES) {
      assert.match(name, /^[a-z]+$/, name);
      assert.ok(KINDS[name].label.length > 0, name);
      assert.ok(KINDS[name].fits.length > 20, name);
    }
  });

  test('the kinds are listed one to a line, and in a sentence', () => {
    const lines = describeKinds('  ').split('\n');
    assert.equal(lines.length, KIND_NAMES.length);
    assert.equal(lines[0], `  - \`tower\`: ${KINDS.tower.fits}.`);
    assert.ok(lines.some((l) => l.startsWith('  - `lighthouse`: ')));
    assert.equal(kindsInWords(), 
      'tower, cabin, factory, prefab, castle, library, datacenter, lighthouse, pagoda, windmill, dam, bridge, ' +
        'market, observatory, launchpad, theater or funfair',
    );
  });

  test('a blueprint may name any kind, with that kind\'s own choices', () => {
    for (const name of KIND_NAMES) assert.deepEqual(parseBlueprint(JSON.stringify({ archetype: name })), { archetype: name });
    assert.deepEqual(parseBlueprint('{"archetype":"castle","style":{"palette":"obsidian","roof":"gold","flag":"red"}}'), {
      archetype: 'castle',
      style: { palette: 'obsidian', roof: 'gold', flag: 'red' },
    });
    assert.deepEqual(parseBlueprint('{"archetype":"lighthouse","style":{"palette":"red bands","flag":"red"}}'), {
      archetype: 'lighthouse',
      style: { palette: 'red bands' },
    });
    assert.equal(overridesFor('datacenter', { lights: 'magenta' }).get(K.accent), 3);
  });
});

describe('a blueprint with character', () => {
  let root = '';
  before(async () => {
    process.env.GIT_CEILING_DIRECTORIES = tmpdir();
    root = await mkdtemp(join(tmpdir(), 'codecrane-style-'));
  });
  after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test('keeps a valid style and drops names it does not know', () => {
    assert.deepEqual(parseBlueprint('{"archetype":"tower","style":{"palette":"midnight","roof":"moat"}}'), {
      archetype: 'tower',
      style: { palette: 'midnight' },
    });
    assert.deepEqual(parseBlueprint('{"archetype":"tower","style":{"roof":"moat"}}'), { archetype: 'tower' });
    assert.deepEqual(parseBlueprint('{"archetype":"tower","style":"dark"}'), { archetype: 'tower' });
  });

  test('a style for another kind of building is not carried over', () => {
    assert.deepEqual(parseBlueprint('{"archetype":"cabin","style":{"palette":"midnight","roof":"navy"}}'), {
      archetype: 'cabin',
      style: { roof: 'navy' },
    });
  });

  test('is written and read back, and reaches the page', async () => {
    await writeBlueprint(root, { archetype: 'tower', reason: 'Payments.', style: { palette: 'midnight', roof: 'helipad' } });
    assert.deepEqual(await readBlueprint(root), {
      archetype: 'tower',
      reason: 'Payments.',
      style: { palette: 'midnight', roof: 'helipad' },
    });
    const text = await readFile(join(root, '.codecrane/blueprint.json'), 'utf8');
    assert.ok(text.includes('"palette": "midnight"'));

    const staticDir = await mkdtemp(join(tmpdir(), 'codecrane-static-'));
    const server = await startServer({ root, staticDir, port: 47_680 });
    try {
      const state = (await (await fetch(`${server.url}/state`)).json()) as SiteState;
      assert.deepEqual(state.style, { palette: 'midnight', roof: 'helipad' });
      assert.equal(state.archetype, 'tower');
    } finally {
      await server.close();
      await rm(staticDir, { recursive: true, force: true });
    }
  });
});

describe('what agents are told', () => {
  test('the skill and the note describe every kind of building', () => {
    for (const name of KIND_NAMES) {
      assert.ok(SKILL.includes(`- \`${name}\`: ${KINDS[name].fits}.`), `skill: ${name}`);
      assert.ok(NOTE.includes(`- \`${name}\`: ${KINDS[name].fits}.`), `note: ${name}`);
    }
    assert.ok(SKILL.includes(`argument-hint: "[${KIND_NAMES.join('|')}]"`));
    assert.ok(!/\bfour\b/.test(SKILL));
  });

  test('the skill lists every option of every building, spelled as the catalog has it', () => {
    for (const [type, fields] of Object.entries(CATALOG)) {
      assert.ok(SKILL.includes(`\`${type}\``), type);
      for (const { options } of Object.values(fields)) {
        for (const o of options as readonly { name: string }[]) assert.ok(SKILL.includes(o.name), `${type}: ${o.name}`);
      }
    }
    assert.ok(SKILL.includes('"style": { "palette": "midnight", "roof": "helipad" }'));
  });

  test('the note for other agents points at the options and how to choose', () => {
    assert.ok(NOTE.includes('npx codecrane blueprint --options <type>'));
    assert.ok(NOTE.includes('--style palette=<name>'));
  });
});

import type { Archetype, ArchetypeId } from '../archetype';
import { cabin } from './cabin';
import { factory } from './factory';
import { prefab } from './prefab';
import { tower } from './tower';

export const ARCHETYPES: Record<ArchetypeId, Archetype> = { tower, cabin, factory, prefab };

import type { Archetype, ArchetypeId } from '../archetype';
import { cabin } from './cabin';
import { castle } from './castle';
import { datacenter } from './datacenter';
import { factory } from './factory';
import { library } from './library';
import { lighthouse } from './lighthouse';
import { prefab } from './prefab';
import { tower } from './tower';

export const ARCHETYPES: Record<ArchetypeId, Archetype> = {
  tower,
  cabin,
  factory,
  prefab,
  castle,
  library,
  datacenter,
  lighthouse,
};

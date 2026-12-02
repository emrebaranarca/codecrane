import type { Archetype, ArchetypeId } from '../archetype';
import { bridge } from './bridge';
import { cabin } from './cabin';
import { castle } from './castle';
import { dam } from './dam';
import { datacenter } from './datacenter';
import { factory } from './factory';
import { library } from './library';
import { lighthouse } from './lighthouse';
import { pagoda } from './pagoda';
import { prefab } from './prefab';
import { tower } from './tower';
import { windmill } from './windmill';

export const ARCHETYPES: Record<ArchetypeId, Archetype> = {
  tower,
  cabin,
  factory,
  prefab,
  castle,
  library,
  datacenter,
  lighthouse,
  pagoda,
  windmill,
  dam,
  bridge,
};

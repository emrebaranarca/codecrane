import type { Archetype, ArchetypeId } from '../archetype';
import { bridge } from './bridge';
import { cabin } from './cabin';
import { castle } from './castle';
import { dam } from './dam';
import { datacenter } from './datacenter';
import { factory } from './factory';
import { funfair } from './funfair';
import { launchpad } from './launchpad';
import { library } from './library';
import { lighthouse } from './lighthouse';
import { market } from './market';
import { observatory } from './observatory';
import { pagoda } from './pagoda';
import { prefab } from './prefab';
import { station } from './station';
import { theater } from './theater';
import { robot } from './robot';
import { greenhouse } from './greenhouse';
import { airship } from './airship';
import { harbor } from './harbor';
import { volcano } from './volcano';
import { clocktower } from './clocktower';
import { mine } from './mine';
import { treehouse } from './treehouse';
import { pyramid } from './pyramid';
import { jukebox } from './jukebox';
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
  market,
  observatory,
  launchpad,
  theater,
  funfair,
  station,
  robot,
  greenhouse,
  airship,
  harbor,
  volcano,
  clocktower,
  mine,
  treehouse,
  pyramid,
  jukebox,
};

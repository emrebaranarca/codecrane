import { hex } from '../engine/pixels';

// Based on the Sweetie 16 palette, plus a few earth tones for the ground.
export const C = {
  ink: hex('#1a1c2c'),
  red: hex('#b13e53'),
  orange: hex('#ef7d57'),
  sand: hex('#ffcd75'),
  lime: hex('#a7f070'),
  green: hex('#38b764'),
  teal: hex('#257179'),
  navy: hex('#29366f'),
  blue: hex('#3b5dc9'),
  sky: hex('#41a6f6'),
  cyan: hex('#73eff6'),
  white: hex('#f4f4f4'),
  mist: hex('#94b0c2'),
  slate: hex('#566c86'),
  dusk: hex('#333c57'),

  leaf: hex('#4fc56a'),
  soil: hex('#8a5a3c'),
  soilDark: hex('#6a4230'),
  dirt: hex('#d2ad74'),
  dirtDark: hex('#b9925c'),
  concrete: hex('#c3cbd1'),
  crane: hex('#f6c445'),
  craneDark: hex('#c98f2b'),
};

/** Brightness of each visible face. The light comes from the upper left. */
export const L = { top: 1, left: 0.88, right: 0.64 };

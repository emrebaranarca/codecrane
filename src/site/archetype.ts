import type { Color, PixelBuffer } from '../engine/pixels';
import type { ArchetypeName } from './catalog';
import type { Rect } from './draw-ground';
import type { Traits } from './traits';

/** Floor height in pixels. */
export const FH = 8;

export type ArchetypeId = ArchetypeName;

/** Paint for a wall: (u, v) are pixel column and pixel height within one floor. */
export type FacePaint = (u: number, v: number) => number;

/** One building volume: the main building or a wing. */
export interface MassView {
  slot: number;
  seed: number;
  x: number;
  y: number;
  w: number;
  d: number;
  /** Floors standing right now. Fractional while a floor is going up or coming down. */
  built: number;
  /** Floors the code calls for. */
  target: number;
  wall: Color;
  /** Pixel column of the door's center on the left face, or -1 for no door. */
  door: number;
  /** Crack pixels, keyed with crackKey. */
  cracks: Set<number> | null;
  /** Changes every few seconds so a few windows switch on and off. */
  lightTick: number;
  blink: boolean;
  time: number;
  /** True while the site is building or demolishing. */
  active: boolean;
  /** The project's fingerprint. */
  traits: Traits;
}

/** What a building's shape depends on: which slot it is, its footprint, and its floors. */
export type Footing = Pick<MassView, 'slot' | 'w' | 'd' | 'target'>;

/** Everything around the buildings. */
export interface Scene {
  bounds: Rect;
  /** A shared settlement quay occupies the front edge of this row. */
  settlementQuay?: boolean;
  /** Side length of the main building. */
  tw: number;
  pile: { x: number; y: number };
  hut: { x: number; y: number };
  /** Walkway from the front door to the plot edge, if a door is visible. */
  path: { x0: number; x1: number; y0: number } | null;
  /** The rectangle that holds every building on the plot. */
  built: Rect;
  /** Every volume standing on the plot. */
  masses: readonly MassView[];
  /** Height in pixels the water behind a row of walls has risen to. */
  level: number;
  time: number;
  active: boolean;
  /** The project's fingerprint. */
  traits: Traits;
}

/** A kind of building. The layout is shared; the look and the growth caps are not. */
export interface DeliveryStrip {
  x: number;
  y: number;
  horizontal?: true;
  truck?: { x: number; y: number };
  /** Solid fill connected to a bank or island, with a paved surface at ground level. */
  quay?: Rect;
}

export interface Archetype {
  id: ArchetypeId;
  label: string;
  /** Families of wall colors, one color per slot. A project's fingerprint picks the family. */
  palettes: readonly (readonly Color[])[];
  /**
   * How the volumes are arranged. Without it, wings lean on the main building.
   * 'wall' puts them side by side as one wall of one height. 'towers' stands
   * them apart in a row, each in the middle of its own stretch.
   */
  row?: 'wall' | 'towers';
  /** Most floors for the main building and for a wing. Growth past the cap widens the footprint. */
  cap: readonly [number, number];
  /** Pixels the crane keeps above the tallest floor, to clear the roof. */
  clearance(floors: number): number;
  /**
   * How far a floor is set in from the building's footprint, in units, on
   * every side. Lets a shaft taper or a building step back as it rises.
   */
  inset?(m: Footing, floor: number): number;
  facade(m: MassView, floor: number, face: 0 | 1): FacePaint;
  /**
   * Draws a finished floor that is not a box: something round, say. Returns
   * false for a floor that should have its walls drawn as usual.
   */
  shape?(pb: PixelBuffer, m: MassView, floor: number, z: number): boolean;
  /** Whatever stands out from a finished floor: eaves, buttresses. z is the foot of the floor. */
  trim?(pb: PixelBuffer, m: MassView, floor: number, z: number): void;
  roof(pb: PixelBuffer, m: MassView, z: number): void;
  /** Compact annex finishes. Omitted callbacks use the shared shopfront and roof. */
  annex?: Partial<Pick<Archetype, 'facade' | 'roof'>>;
  ground(pb: PixelBuffer, s: Scene, pads: Rect[]): void;
  props(pb: PixelBuffer, s: Scene): void;
  /** Keep a distinctive main roof clear by moving its scaffold to the first storey. */
  scaffoldAtBase?: true;
  /** Stage widening at the front of the plot when props occupy the ground around the building. */
  scaffoldInFront?: true;
  /** Reserve deliveries and the truck where the normal yard would occupy water or tracks. */
  deliveryStrip?(s: Scene): DeliveryStrip | undefined;
  /** Whether an original ground cell can support a construction plot. */
  workGround?(s: Scene, x: number, y: number): boolean;
}

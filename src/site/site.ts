import { PixelBuffer } from '../engine/pixels';
import { hash3, strHash } from '../engine/hash';
import { ARCHETYPES } from './arch';
import { type Archetype, type ArchetypeId, FH, type MassView, type Scene } from './archetype';
import { COUNTER_JIB, type CraneView, drawCrane } from './draw-crane';
import { type Rect, SOIL } from './draw-ground';
import { crackKey, drawMass, insetAt } from './draw-mass';
import { type ModuleMetrics, type ProjectMetrics, floorsFor, footprintFor } from './model';
import { type Style, overridesFor } from './catalog';
import { type Traits, choose, traitsFor } from './traits';

/** The main building plus up to four wings. Further modules fold into the last wing. */
const MAX_SLOTS = 5;
/** Floors per second at speed 1. */
const BUILD_RATE = 0.3;
/** Widest main building, in world units. */
const MAX_SIDE = 27;
/** Crane mast position, behind the main building. */
const MAST_X = 1;
const MAST_Y = -5;

interface Slot {
  id: string;
  seed: number;
  built: number;
}

/** Where one slot's volume stands and how tall it should be. */
interface Dim {
  slot: number;
  x: number;
  y: number;
  w: number;
  d: number;
  target: number;
  door: number;
}

interface Layout {
  dims: Dim[];
  /** Target floors per slot, including slots with nothing standing. */
  targets: number[];
  tw: number;
  bounds: Rect;
  pileY: number;
  hut: { x: number; y: number };
  path: Scene['path'];
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (t: number): number => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

/**
 * A construction site for one project. Feed it metrics with setMetrics, step
 * it with update, and render() returns the current frame.
 */
export class Site {
  /** Animation speed multiplier. */
  speed = 1;
  /** True while a coding agent is at work, even if no floor is changing right now. */
  agentActive = false;

  private traits: Traits = traitsFor(0);
  private seedValue = 0;
  private styleValue: Style = {};

  /** The project's fingerprint. Two projects with different seeds get different-looking buildings. */
  get seed(): number {
    return this.seedValue;
  }

  set seed(value: number) {
    if (value === this.seedValue) return;
    this.seedValue = value;
    this.retrait();
  }

  /** Choices made by name, which take the place of the fingerprint's own. Unknown names are ignored. */
  get style(): Style {
    return this.styleValue;
  }

  set style(value: Style) {
    if (JSON.stringify(value) === JSON.stringify(this.styleValue)) return;
    this.styleValue = { ...value };
    this.retrait();
  }

  private retrait(): void {
    this.traits = traitsFor(this.seedValue, overridesFor(this.arch.id, this.styleValue));
  }

  private arch: Archetype = ARCHETYPES.tower;
  private slots: Slot[] = [];
  private metrics: ProjectMetrics = { modules: [], failingTests: 0 };
  private cracks = new Map<number, Set<number>>();
  private time = 0;
  private craneTop = 30;
  private cycle = 0;
  private working = false;
  private pb: PixelBuffer | null = null;

  get archetype(): ArchetypeId {
    return this.arch.id;
  }

  set archetype(id: ArchetypeId) {
    this.arch = ARCHETYPES[id];
    // A style names options of one kind of building, so it is read again for the new kind.
    this.retrait();
    this.rebuildCracks();
  }

  setMetrics(m: ProjectMetrics): void {
    this.metrics = m;
    // A module keeps its slot while it has code, so buildings never swap places.
    // A slot whose module is gone and whose building is fully down can be reused.
    const alive = new Set(m.modules.filter((x) => x.loc > 0).map((x) => x.name));
    const known = new Set(this.slots.map((s) => s.id));
    const fresh = m.modules
      .filter((x) => !known.has(x.name) && x.loc > 0)
      .sort((a, b) => b.loc - a.loc);
    for (const f of fresh) {
      const slot = { id: f.name, seed: strHash(f.name), built: 0 };
      const vacant = this.slots.findIndex((s) => !alive.has(s.id) && s.built <= 1e-4);
      if (vacant >= 0) this.slots[vacant] = slot;
      else if (this.slots.length < MAX_SLOTS) this.slots.push(slot);
    }
    this.rebuildCracks();
  }

  /** Jump straight to the finished state, with no construction animation. */
  settle(): void {
    const targets = this.layout().targets;
    let tallest = 0;
    this.slots.forEach((s, i) => {
      s.built = targets[i];
      tallest = Math.max(tallest, s.built);
    });
    this.working = false;
    this.cycle = 0;
    this.craneTop = tallest * FH + this.arch.clearance(tallest);
  }

  /** The wall color of each slot, for this project and building type. */
  walls(): number[] {
    return choose(this.traits, this.arch.palettes);
  }

  /** True while any floor is going up or coming down. */
  get busy(): boolean {
    return this.working || this.cycle > 0;
  }

  /** Floors each slot is heading for and has standing, in slot order. */
  floors(): { id: string; target: number; built: number }[] {
    const targets = this.layout().targets;
    return this.slots.map((s, i) => ({ id: s.id, target: targets[i], built: s.built }));
  }

  update(dt: number): void {
    this.time += dt;
    const targets = this.layout().targets;
    let working = false;
    let tallest = 0;
    this.slots.forEach((s, i) => {
      const gap = targets[i] - s.built;
      if (Math.abs(gap) > 1e-4) {
        working = true;
        const rate = Math.max(BUILD_RATE, Math.abs(gap) / 12) * this.speed;
        s.built += Math.sign(gap) * Math.min(Math.abs(gap), rate * dt);
      }
      tallest = Math.max(tallest, s.built, targets[i]);
    });
    this.working = working;

    // The crane finishes its trip before it parks.
    if (working || this.cycle > 0) {
      this.cycle += dt * BUILD_RATE * this.speed;
      if (this.cycle >= 1) this.cycle = working ? this.cycle - 1 : 0;
    }
    const want = tallest * FH + this.arch.clearance(tallest);
    this.craneTop += (want - this.craneTop) * Math.min(1, dt * 2.5 * this.speed);
  }

  render(): ImageData {
    const lay = this.layout();
    const b = lay.bounds;
    const top = Math.round(this.craneTop);

    const margin = 3;
    const pMin = 2 * (b.x0 - b.y1);
    const pMax = 2 * (b.x1 - b.y0);
    const rowTop = b.x0 + b.y0 - (top + 16);
    const rowBottom = b.x1 + b.y1 + SOIL;
    const w = pMax - pMin + 2 * margin;
    const h = Math.ceil((rowBottom - rowTop + 2 * margin) / 8) * 8;
    if (this.pb === null || this.pb.w !== w || this.pb.h !== h) {
      this.pb = new PixelBuffer(w, h);
    } else {
      this.pb.clear();
    }
    const pb = this.pb;
    pb.ox = margin - pMin;
    pb.oy = h - margin - rowBottom;

    const masses = this.views(lay);
    const scene: Scene = {
      bounds: b,
      tw: lay.tw,
      pile: { x: MAST_X - 1, y: lay.pileY },
      hut: lay.hut,
      path: lay.path,
      built: {
        x0: Math.min(0, ...masses.map((m) => m.x)),
        y0: Math.min(0, ...masses.map((m) => m.y)),
        x1: Math.max(lay.tw, ...masses.map((m) => m.x + m.w)),
        y1: Math.max(lay.tw, ...masses.map((m) => m.y + m.d)),
      },
      time: this.time,
      active: this.working || this.agentActive,
      traits: this.traits,
    };
    const pads = masses.map((m) => ({
      x0: m.x - 1,
      y0: m.y - 1,
      x1: m.x + m.w + 1,
      y1: m.y + m.d + 1,
    }));
    this.arch.ground(pb, scene, pads);
    this.arch.props(pb, scene);
    for (const m of masses) drawMass(pb, m, this.arch);
    drawCrane(pb, this.crane(lay, masses, top));
    return pb.image;
  }

  /** Metrics behind a slot. The last slot also absorbs modules that got no slot. */
  private slotMetrics(i: number): ModuleMetrics {
    const id = this.slots[i].id;
    const own = this.metrics.modules.find((m) => m.name === id);
    const out = { name: id, files: own?.files ?? 0, loc: own?.loc ?? 0 };
    if (i === MAX_SLOTS - 1) {
      const slotted = new Set(this.slots.map((s) => s.id));
      for (const m of this.metrics.modules) {
        if (slotted.has(m.name)) continue;
        out.files += m.files;
        out.loc += m.loc;
      }
    }
    return out;
  }

  /**
   * Where every volume stands. The main building's back corner is the world
   * origin. Wings attach to its two visible faces so none hides behind it:
   * slots 1 and 3 on the left face, slots 2 and 4 on the right face.
   */
  private layout(): Layout {
    const arch = this.arch;
    const sized = this.slots.map((_, i) => {
      const m = this.slotMetrics(i);
      const want = floorsFor(m.loc);
      const floors = Math.min(arch.cap[i === 0 ? 0 : 1], want);
      // Floors past the cap turn into a wider footprint.
      return { floors, grow: want - floors, files: m.files };
    });
    const has = (i: number): boolean =>
      i < this.slots.length && (this.slots[i].built > 1e-4 || sized[i].floors > 0);

    let tw = 9;
    if (sized.length > 0) {
      tw = Math.min(MAX_SIDE, footprintFor(sized[0].files) + 3 * Math.floor(sized[0].grow / 2));
    }
    // Two wings on one face need room for both, plus a gap.
    if (has(3) || has(4)) tw = Math.max(tw, 15);

    const reach = (i: number): number =>
      Math.max(6, footprintFor(sized[i].files) - 3) + 3 * Math.floor(sized[i].grow / 3);
    const depth = (i: number): number => {
      if (!has(i)) return 0;
      return sized[i].files > 6 || sized[i].grow >= 4 ? 9 : 6;
    };
    const a = has(1) ? Math.min(reach(1), tw - (has(3) ? 9 : 0)) : 0;
    const c = has(3) ? Math.min(reach(3), tw - a - 3) : 0;
    const b = has(2) ? Math.min(reach(2), tw - (has(4) ? 9 : 0)) : 0;
    const e = has(4) ? Math.min(reach(4), tw - b - 3) : 0;

    // The front door goes in the gap between the left-face wings, else on the first wing.
    const gap = tw - a - c;
    const mainDoor = has(0) && gap >= 3 ? c + tw - a : -1;
    const wingDoor = mainDoor < 0 && has(1) ? a : -1;
    let path: Scene['path'] = null;
    if (mainDoor >= 0) {
      const px = Math.floor(mainDoor / 2);
      path = { x0: px - 1, x1: px + 1, y0: tw };
    } else if (wingDoor >= 0) {
      const px = tw - a + Math.floor(a / 2);
      path = { x0: px - 1, x1: px + 1, y0: tw + depth(1) };
    }

    const rects: [number, number, number, number][] = [
      [0, 0, tw, tw],
      [tw - a, tw, a, depth(1)],
      [tw, tw - b, depth(2), b],
      [0, tw, c, depth(3)],
      [tw, 0, depth(4), e],
    ];
    const dims: Dim[] = [];
    this.slots.forEach((_, i) => {
      if (!has(i)) return;
      const [x, y, w, d] = rects[i];
      const door = i === 0 ? mainDoor : i === 1 ? wingDoor : -1;
      dims.push({ slot: i, x, y, w, d, target: sized[i].floors, door });
    });

    const front = Math.max(depth(1), depth(3));
    const side = Math.max(depth(2), depth(4));
    const pileY = tw + front + 3;
    return {
      dims,
      targets: sized.map((s) => s.floors),
      tw,
      pileY,
      path,
      hut: { x: tw + side + 3, y: tw - 7 },
      bounds: { x0: -4, x1: tw + side + 9, y0: MAST_Y - COUNTER_JIB - 1, y1: pileY + 7 },
    };
  }

  private views(lay: Layout): MassView[] {
    const lightTick = Math.floor(this.time / 4);
    const blink = this.time % 1.2 < 0.6;
    const walls = this.walls();
    return lay.dims.map((d) => ({
      ...d,
      // Mixed with the project's seed, so two projects' `src` folders do not light the same windows.
      seed: this.slots[d.slot].seed ^ this.traits.seed,
      built: this.slots[d.slot].built,
      wall: walls[d.slot % walls.length],
      traits: this.traits,
      cracks: this.cracks.get(d.slot) ?? null,
      lightTick,
      blink,
      time: this.time,
      active: this.working || this.agentActive,
    }));
  }

  /** Crane pose for the current point in its pick, carry, and drop cycle. */
  private crane(lay: Layout, masses: MassView[], top: number): CraneView {
    const carryZ = top - 8;
    const pickY = lay.pileY;
    const pickZ = 4;

    // Drop on whichever volume is under the jib and still changing, else the main building.
    const under = masses.filter((m) => m.x <= MAST_X + 1 && MAST_X + 1 < m.x + m.w);
    const active = under.find((m) => Math.abs(m.built - m.target) > 1e-4) ?? under[0];
    const dropY = active ? active.y + (active.d >> 1) - 1 : pickY;
    const dropZ = active ? Math.ceil(active.built) * FH : pickZ;

    const p = this.cycle;
    let trolleyY = pickY;
    let hookZ = carryZ;
    let load = false;
    if (p > 0) {
      if (p < 0.12) {
        hookZ = lerp(carryZ, pickZ, ease(p / 0.12));
      } else if (p < 0.34) {
        hookZ = lerp(pickZ, carryZ, ease((p - 0.12) / 0.22));
        load = true;
      } else if (p < 0.56) {
        trolleyY = lerp(pickY, dropY, ease((p - 0.34) / 0.22));
        load = true;
      } else if (p < 0.76) {
        trolleyY = dropY;
        hookZ = lerp(carryZ, dropZ, ease((p - 0.56) / 0.2));
        load = true;
      } else {
        trolleyY = lerp(dropY, pickY, ease((p - 0.86) / 0.14));
        hookZ = lerp(dropZ, carryZ, ease((p - 0.76) / 0.1));
      }
    }
    return {
      mx: MAST_X,
      my: MAST_Y,
      top,
      jibEnd: lay.pileY + 4,
      trolleyY,
      hookZ,
      load,
      blink: this.time % 1.2 < 0.6,
      manned: this.working || this.agentActive,
    };
  }

  /** One crack per failing test, up to six, walking down the lower floors. */
  private rebuildCracks(): void {
    this.cracks.clear();
    const count = Math.min(6, this.metrics.failingTests);
    const standing = this.layout().dims.filter((d) => d.target > 0);
    if (standing.length === 0) return;
    for (let n = 0; n < count; n++) {
      const d = standing[n % standing.length];
      const seed = this.slots[d.slot].seed;
      const face = hash3(seed, n, 11) < 0.5 ? 0 : 1;
      // Where floors step in, a crack keeps to the width of the narrowest one.
      let inset = 0;
      for (let f = 0; f < d.target; f++) inset = Math.max(inset, insetAt(this.arch, d, f));
      const width = 2 * ((face === 0 ? d.w : d.d) - 2 * inset);
      const half = width >> 1;
      const height = d.target * FH;
      let u = 2 + Math.floor(hash3(seed, n, 12) * (width - 4));
      const from = Math.min(height - 2, 12 + Math.floor(hash3(seed, n, 13) * 30));
      const to = Math.max(1, from - 10 - Math.floor(hash3(seed, n, 14) * 14));
      const set = this.cracks.get(d.slot) ?? new Set<number>();
      for (let z = from; z >= to; z--) {
        set.add(crackKey(face, u - half, z));
        const r = hash3(seed + n, z, 15);
        const step = r < 0.3 ? -1 : r > 0.7 ? 1 : 0;
        if (step !== 0) {
          u = Math.max(1, Math.min(width - 2, u + step));
          set.add(crackKey(face, u - half, z));
        }
      }
      this.cracks.set(d.slot, set);
    }
  }
}

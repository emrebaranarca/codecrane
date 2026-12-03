import { PixelBuffer } from '../engine/pixels';
import { hash3, strHash } from '../engine/hash';
import { ARCHETYPES } from './arch';
import { type Archetype, type ArchetypeId, FH, type MassView, type Scene } from './archetype';
import { COUNTER_JIB, type CraneView, drawCrane } from './draw-crane';
import { SCAFFOLD_STEPS, deliveriesFor, drawDeliveries, drawFlatbed, drawGroundScaffold, drawScaffold } from './draw-progress';
import { type Rect, SOIL, WORK_QUAY_Z, drawWorkQuay } from './draw-ground';
import { crackKey } from './crack';
import { drawMass, insetAt } from './draw-mass';
import { type ModuleMetrics, type ProjectMetrics, floorProgress, floorsFor, footprintFor, settlementScale } from './model';
import { type Style, overridesFor } from './catalog';
import { type AnnexScaffold, drawSettlement, settlementClearance, settlementPlan } from './settlement';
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

export interface SceneRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SceneFocus {
  frame: SceneRect;
  work: SceneRect;
  floor?: SceneRect;
  yard: SceneRect;
  hook: SceneRect | null;
  completedFloors: number;
  crackRevision: number;
}

interface WorkPlot {
  x: number;
  y: number;
  w: number;
  d: number;
}

function projected(pb: PixelBuffer, { x, y, w, d }: WorkPlot, low: number, high: number, reach = 0): SceneRect {
  const left = Math.max(0, Math.floor(pb.ox + 2 * (x - y - d - reach)) - 1);
  const top = Math.max(0, Math.floor(pb.oy + x + y - high) - 1);
  const right = Math.min(pb.w, Math.ceil(pb.ox + 2 * (x + w + reach - y)) + 2);
  const bottom = Math.min(pb.h, Math.ceil(pb.oy + x + w + y + d + 2 * reach - low) + 2);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function union(a: SceneRect, b: SceneRect): SceneRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y };
}

function plotOverlaps(a: WorkPlot, b: WorkPlot): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.d && a.y + a.d > b.y;
}

/** Test the projected lower half against the other volumes, including their eaves. */
function plotVisible(p: WorkPlot, masses: MassView[], z = 3, except = -1): boolean {
  let visible = 0;
  for (const [x, y] of [[p.x + p.w / 2, p.y + p.d], [p.x + p.w, p.y + p.d / 2], [p.x + p.w, p.y + p.d]]) {
    if (!masses.some((m) => {
      if (m.slot === except || m.built <= 0) return false;
      const enter = Math.max(0.5, m.x - x, m.y - y);
      const exit = Math.min(m.x + m.w - x, m.y + m.d - y, (m.built * FH + 3 - z) / 2);
      return enter < exit;
    })) visible++;
  }
  return visible >= 2;
}

interface Growth {
  dim: Dim;
  mode: 'floor' | 'width';
  extension?: Dim;
  progress: number;
}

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
  /** Depth of the main building. */
  td: number;
  /** Where the crane's mast stands along x. */
  mastX: number;
}

/** The sizes a layout is made from, in units. They change a step at a time, so a building widens instead of jumping. */
interface Plan {
  /** Side of the main building, or the length of the main stretch of a row. */
  tw: number;
  /** Length of each wing along the wall it leans on, or of each stretch of a row. 0 where nothing stands. */
  reach: number[];
  /** How far each wing stands out. */
  depth: number[];
}

/** Units a side grows or shrinks by at once: one bay of windows. */
const STEP = 3;
/** Seconds between two steps at speed 1. */
const STEP_TIME = 0.45;

/** One step from a size toward another. A thing that was not there, or is gone, has nothing to step from. */
const toward = (now: number, goal: number): number =>
  now === 0 || goal === 0 ? goal : now + Math.max(-STEP, Math.min(STEP, goal - now));

/** Slots from left to right where volumes stand in a row: the main one in the middle. */
const ROW = [3, 1, 0, 2, 4];
/** Depth of a wall, and of a tower with a road running through it. */
const ROW_DEPTH = { wall: 6, towers: 10 };
/** Width of a tower in a row. */
const TOWER = 4;
/** Longest a row may get, so that it still fills the corner window at full size. */
const MAX_ROW = 72;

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
    this.settlementLayer = null;
  }

  private arch: Archetype = ARCHETYPES.tower;
  private slots: Slot[] = [];
  private metrics: ProjectMetrics = { modules: [], failingTests: 0 };
  private cracks = new Map<number, Set<number>>();
  private time = 0;
  private craneTop = 30;
  private level = 0;
  private plan: Plan | null = null;
  private stepIn = STEP_TIME;
  private cycle = 0;
  private working = false;
  private settlement = 0;
  private settlementGoal = 0;
  private settlementFrom = 0;
  private pb: PixelBuffer | null = null;
  private cameraFocus: SceneFocus | null = null;
  private completedFloors = 0;
  private crackRevision = 0;
  private growth: (Growth | null)[] = [];
  private settlementProgress = false;
  private settlementLayer: { key: string; paint(pb: PixelBuffer): void; scaffold: AnnexScaffold | null } | null = null;

  /** Projected areas from the last frame rendered with camera tracking. */
  focus(): SceneFocus | null {
    return this.cameraFocus;
  }

  get archetype(): ArchetypeId {
    return this.arch.id;
  }

  set archetype(id: ArchetypeId) {
    this.arch = ARCHETYPES[id];
    this.plan = null;
    // A style names options of one kind of building, so it is read again for the new kind.
    this.retrait();
    this.rebuildCracks();
    this.planGrowth();
  }

  setMetrics(m: ProjectMetrics, keepSlots = false): void {
    this.metrics = m;
    let lines = 0;
    let files = 0;
    for (const module of m.modules) {
      if (module.loc <= 0) continue;
      lines += module.loc;
      files += module.files;
    }
    const scale = settlementScale(lines, files);
    if (scale !== this.settlementGoal) {
      this.settlementFrom = this.settlement;
      this.settlementGoal = scale;
    }
    if (!keepSlots) this.assignSlots(m.modules);
    this.rebuildCracks();
    this.planGrowth();
  }

  private assignSlots(modules: ModuleMetrics[]): void {
    // A module keeps its slot while it has code, so buildings never swap places.
    // A slot whose module is gone and whose building is fully down can be reused.
    const alive = new Set(modules.filter((x) => x.loc > 0).map((x) => x.name));
    const known = new Set(this.slots.map((s) => s.id));
    const fresh = modules
      .filter((x) => !known.has(x.name) && x.loc > 0)
      .sort((a, b) => b.loc - a.loc);
    for (const f of fresh) {
      const slot = { id: f.name, seed: strHash(f.name), built: 0 };
      const vacant = this.slots.findIndex((s) => !alive.has(s.id) && s.built <= 1e-4);
      if (vacant >= 0) this.slots[vacant] = slot;
      else if (this.slots.length < MAX_SLOTS) this.slots.push(slot);
    }
  }

  /** Jump straight to the finished state, with no construction animation. */
  settle(): void {
    this.plan = this.goal();
    this.settlement = this.settlementGoal;
    const targets = this.layout().targets;
    let tallest = 0;
    this.slots.forEach((s, i) => {
      s.built = targets[i];
      tallest = Math.max(tallest, s.built);
    });
    this.working = false;
    this.cycle = 0;
    this.craneTop = tallest * FH + this.arch.clearance(tallest);
    this.level = this.holding();
  }

  /** How high the water behind a wall can stand: short of its lowest part. */
  private holding(): number {
    if (this.arch.row !== 'wall') return 0;
    const dims = this.layout().dims;
    if (dims.length === 0) return 0;
    return Math.min(...dims.map((d) => this.slots[d.slot].built)) * FH * 0.8;
  }

  /** The wall color of each slot, for this project and building type. */
  walls(): number[] {
    return choose(this.traits, this.arch.palettes);
  }

  /** True while any floor is going up or coming down. */
  get busy(): boolean {
    return this.working || this.cycle > 0 || this.widening || this.settlement !== this.settlementGoal;
  }

  /** True while the footprint is on its way to another size. */
  private get widening(): boolean {
    return this.plan !== null && JSON.stringify(this.plan) !== JSON.stringify(this.goal());
  }

  /** Move the footprint one step toward what the code calls for. */
  private widen(dt: number): void {
    const goal = this.goal();
    // Before anything stands there is nothing to see growing.
    if (this.plan === null || this.slots.every((s) => s.built <= 1e-4)) {
      this.plan = goal;
      return;
    }
    const now = this.plan;
    // A wing that has just been added, or is gone, takes its size at once.
    const step = (sizes: number[], to: number[], stride: boolean): number[] =>
      sizes.map((n, i) => (n === 0 || to[i] === 0 ? to[i] : stride ? toward(n, to[i]) : n));
    this.stepIn -= dt * this.speed;
    const stride = this.stepIn <= 0;
    if (stride) this.stepIn = STEP_TIME;
    this.plan = {
      tw: stride ? toward(now.tw, goal.tw) : now.tw,
      reach: step(now.reach, goal.reach, stride),
      depth: step(now.depth, goal.depth, stride),
    };
  }

  /** Floors each slot is heading for and has standing, in slot order. */
  floors(): { id: string; target: number; built: number }[] {
    const targets = this.layout().targets;
    return this.slots.map((s, i) => ({ id: s.id, target: targets[i], built: s.built }));
  }

  update(dt: number, animateDetails = true): void {
    if (animateDetails) this.time += dt;
    this.widen(dt);
    const targets = this.layout().targets;
    let working = false;
    let removed = false;
    let tallest = 0;
    this.slots.forEach((s, i) => {
      const gap = targets[i] - s.built;
      if (Math.abs(gap) > 1e-4) {
        working = true;
        if (!this.ready(i)) return;
        const before = Math.floor(s.built);
        const rate = Math.max(BUILD_RATE, Math.abs(gap) / 12) * this.speed;
        const step = rate * dt;
        if (Math.abs(gap) <= step) {
          s.built = targets[i];
          removed ||= s.built === 0;
        } else {
          s.built += Math.sign(gap) * step;
        }
        this.completedFloors += Math.max(0, Math.floor(s.built) - before);
      }
      tallest = Math.max(tallest, s.built, targets[i]);
    });
    if (removed) this.planGrowth();
    const gap = this.settlementGoal - this.settlement;
    if (gap !== 0) {
      working = true;
      const step = dt * this.speed / 12;
      this.settlement = Math.abs(gap) <= step ? this.settlementGoal : this.settlement + Math.sign(gap) * step;
    }
    this.working = working;

    // The crane finishes its trip before it parks.
    if (working || this.cycle > 0) {
      this.cycle += dt * BUILD_RATE * this.speed;
      if (this.cycle >= 1) this.cycle = working ? this.cycle - 1 : 0;
    }
    const want = tallest * FH + this.arch.clearance(tallest);
    this.craneTop += (want - this.craneTop) * Math.min(1, dt * 2.5 * this.speed);
    this.level += (this.holding() - this.level) * Math.min(1, dt * 1.5 * this.speed);
  }

  /** Raster bounds in projected world coordinates, before camera or export composition. */
  frameBounds(): SceneRect {
    return this.frameGeometry().bounds;
  }

  private frameGeometry() {
    const lay = this.layout();
    const land = this.settlement > 0 ? settlementPlan(lay.bounds, this.settlement, this.arch.row !== undefined) : null;
    const b = land?.bounds ?? lay.bounds;
    const top = Math.round(this.craneTop);

    const margin = 3;
    const pMin = 2 * (b.x0 - b.y1);
    const pMax = 2 * (b.x1 - b.y0);
    const rowTop = b.x0 + b.y0 - (Math.max(top, this.settlement > 0 ? settlementClearance : 0) + 16);
    const rowBottom = b.x1 + b.y1 + SOIL;
    const w = pMax - pMin + 2 * margin;
    const h = Math.ceil((rowBottom - rowTop + 2 * margin) / 8) * 8;
    return { lay, land, top, bounds: { x: pMin - margin, y: rowBottom + margin - h, width: w, height: h } };
  }

  /** Override the measured scaffold progress for side-by-side previews. */
  render(progressPreview?: number, trackCamera = false): ImageData {
    const { lay, land, top, bounds: { x, y, width: w, height: h } } = this.frameGeometry();
    if (this.pb === null || this.pb.w !== w || this.pb.h !== h) {
      this.pb = new PixelBuffer(w, h);
    } else {
      this.pb.clear();
    }
    const pb = this.pb;
    pb.ox = -x;
    pb.oy = -y;

    const masses = this.views(lay);
    const scene: Scene = {
      bounds: lay.bounds,
      settlementQuay: land?.quay,
      tw: lay.tw,
      pile: { x: lay.mastX - 1, y: lay.pileY },
      hut: lay.hut,
      path: lay.path,
      built: {
        x0: Math.min(0, ...masses.map((m) => m.x)),
        y0: Math.min(0, ...masses.map((m) => m.y)),
        x1: Math.max(lay.tw, ...masses.map((m) => m.x + m.w)),
        y1: Math.max(lay.td, ...masses.map((m) => m.y + m.d)),
      },
      masses,
      level: Math.round(this.level),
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
    const deliveries = deliveriesFor(this.metrics.sessionLines ?? 0);
    const strip = this.arch.deliveryStrip?.(scene);
    const deliveryX = strip?.x ?? Math.min(scene.pile.x + 6, lay.bounds.x1 - 16);
    const deliveryY = strip?.y ?? scene.pile.y - 2;
    const turnedStrip = !!strip && !strip.horizontal;
    const truckX = strip?.truck?.x ?? (turnedStrip ? deliveryX - 1 : Math.max(lay.bounds.x0, deliveryX - 6));
    const truckY = strip?.truck?.y ?? (turnedStrip ? deliveryY + 16 : scene.pile.y + 3);
    const reserved = [
      { x: deliveryX, y: deliveryY, w: turnedStrip ? 8 : 16, d: turnedStrip ? 16 : 8 },
      { x: truckX, y: truckY, w: 6, d: 4 },
    ];
    if (strip?.quay) {
      const { x0, x1, y0, y1 } = strip.quay;
      reserved.push({ x: x0, y: y0, w: x1 - x0, d: y1 - y0 });
    }
    if (lay.path) reserved.push({
      x: lay.path.x0, y: lay.path.y0, w: lay.path.x1 - lay.path.x0, d: lay.bounds.y1 - lay.path.y0,
    });
    const onLand = (p: WorkPlot): boolean => {
      if (!this.arch.workGround) return true;
      for (let y = p.y; y < p.y + p.d; y++) {
        for (let x = p.x; x < p.x + p.w; x++) {
          // Settlement paving replaces the shoreline, with lanes kept clear of work.
          const cross = y - lay.bounds.y1;
          if (land?.quay && cross >= -3) {
            if (cross === -3 || cross === 1 || y === land.bounds.y1 - 1) return false;
            continue;
          }
          if (land && cross >= 0) {
            if (cross === 0 || (!this.arch.row && (cross === 7 || cross === 8))) return false;
            continue;
          }
          if (land && x >= lay.bounds.x1) {
            if (x === lay.bounds.x1) return false;
            continue;
          }
          if (!this.arch.workGround(scene, x, y)) return false;
        }
      }
      return true;
    };
    const scaffold = this.scaffoldFor(masses, lay.bounds, reserved, onLand, progressPreview);
    const annex = land && (land.front > 0 || land.side > 0) ? this.paintSettlement(pb, scene, land) : null;
    if (!land || (land.front === 0 && land.side === 0)) this.settlementLayer = null;
    if (deliveries > 0) {
      const quay = strip?.quay;
      if (quay) drawWorkQuay(pb, quay);
      const z = quay ? WORK_QUAY_Z : 0;
      drawDeliveries(pb, deliveryX, deliveryY, deliveries, turnedStrip, z);
      drawFlatbed(pb, truckX, truckY, z);
    }
    for (const m of masses) drawMass(pb, m, this.arch);
    const annexProgress = annex && this.settlementProgress ? progressPreview ?? annex.progress : 0;
    let work: (WorkPlot & { z: number }) | null = null;
    if (annex && annexProgress >= 1 / SCAFFOLD_STEPS && (!scaffold || annex.progress > scaffold.score)
      && (annex.z > 0 || (!reserved.some((p) => plotOverlaps(p, annex)) && onLand(annex) && plotVisible(annex, masses)))) {
      work = annex;
      if (annex.z === 0) drawGroundScaffold(pb, annex, annexProgress, annex.wall);
      else drawScaffold(pb, annex, annex.z, annexProgress, annex.wall);
    } else if (scaffold) {
      if (scaffold.lot) {
        work = { ...scaffold.lot, z: 0 };
        drawGroundScaffold(pb, scaffold.lot, scaffold.progress, scaffold.m.wall);
      } else {
        work = this.roofScaffold(scaffold.m);
        drawScaffold(pb, work, work.z, scaffold.progress, scaffold.m.wall);
      }
    }
    const crane = this.crane(lay, masses, top);
    drawCrane(pb, crane);
    if (trackCamera) {
      const active = masses.find((m) => Math.abs(m.built - m.target) > 1e-4);
      const tallest = masses.reduce<MassView | undefined>((a, m) => !a || m.built > a.built ? m : a, undefined);
      const floor = active ?? tallest;
      const floorZ = Math.ceil(floor?.built ?? 0) * FH;
      const floorArea = floor && projected(pb, floor, floorZ - FH, floorZ + 12);
      const yardZ = strip?.quay ? WORK_QUAY_Z : 0;
      const yard = union(
        projected(pb, reserved[0], yardZ, yardZ + 11),
        projected(pb, reserved[1], yardZ, yardZ + 6),
      );
      this.cameraFocus = {
        frame: { x: 0, y: 0, width: w, height: h },
        work: work ? projected(pb, work, work.z - 4, work.z + 18, work.z > 0 ? 4 : 1)
          : floorArea ?? yard,
        floor: work && active ? floorArea : undefined,
        yard,
        hook: crane.manned ? projected(pb, { x: crane.mx, y: Math.round(crane.trolleyY), w: 2, d: 2 },
          Math.round(crane.hookZ), Math.round(crane.hookZ) + 5) : null,
        completedFloors: this.completedFloors,
        crackRevision: this.crackRevision,
      };
    }
    return pb.image;
  }

  private paintSettlement(pb: PixelBuffer, scene: Scene, land: ReturnType<typeof settlementPlan>): AnnexScaffold | null {
    if (this.settlement !== this.settlementGoal) {
      this.settlementLayer = null;
      return drawSettlement(pb, scene, this.arch, this.settlement, land, this.walls(), this.settlementFrom, this.settlementGoal);
    }

    // Refresh lighting and roof details on the same clock as the windows.
    const tick = Math.floor(this.time / 4);
    const b = scene.bounds;
    const key = [this.arch.id, this.seed, b.x0, b.y0, b.x1, b.y1, this.settlement, scene.masses[0]?.target, scene.active, tick].join(':');
    if (this.settlementLayer?.key !== key) {
      const layer = new PixelBuffer(pb.w, pb.h);
      layer.ox = pb.ox;
      layer.oy = pb.oy;
      const scaffold = drawSettlement(layer, { ...scene, time: tick * 4 }, this.arch, this.settlement, land, this.walls(), this.settlement, this.settlement);
      this.settlementLayer = { key, paint: layer.layer(), scaffold };
    }
    this.settlementLayer.paint(pb);
    return this.settlementLayer.scaffold;
  }

  /** Match the next planned footprint to the same rules that animate widening. */
  private planGrowth(): void {
    const sized = this.sized();
    const plan = this.goal(sized);
    const layout = this.layout(plan);
    const dims = layout.dims;
    const road = this.arch.row === 'towers' ? 2 : 0;
    this.growth = this.slots.map((_, i) => {
      const dim = dims.find((d) => d.slot === i);
      if (!dim || dim.target <= 0) return null;
      const { loc } = this.slotMetrics(i);
      const current = sized[i];
      const cap = this.arch.cap[i === 0 ? 0 : 1];
      if (current.floors < cap) {
        if (current.floors < dim.target) return null;
        return { dim, mode: 'floor', progress: floorProgress(loc) };
      }

      const planAt = (grow: number): Plan => {
        const candidate = sized.slice();
        candidate[i] = { ...current, grow };
        return this.goal(candidate);
      };
      const changed = (grow: number): boolean => {
        const next = planAt(grow);
        if (this.arch.row) return next.reach[i] !== plan.reach[i];
        const other = this.layout(next).dims.find((d) => d.slot === i);
        return !!other && (other.w !== dim.w || other.d !== dim.d);
      };
      // Footprints grow every two or three excess floors. The wing-depth
      // threshold can fall between two such steps.
      let next = current.grow + 1;
      while (next <= current.grow + 3 && !changed(next)) next++;
      if (next > current.grow + 3) return null;
      let start = current.grow;
      while (start > 0 && !changed(start - 1)) start--;
      return {
        dim, mode: 'width', progress: floorProgress(loc, cap - road + start, cap - road + next),
        extension: this.layout(planAt(next)).dims.find((d) => d.slot === i),
      };
    });
    this.settlementProgress = this.growth[0] == null;
  }

  private scaffoldFor(masses: MassView[], bounds: Rect, reserved: WorkPlot[], onLand: (p: WorkPlot) => boolean, preview?: number) {
    if (preview === 0) return null;
    let best: { m: MassView; lot: WorkPlot | null; progress: number; score: number } | null = null;
    for (const m of masses) {
      const growth = this.growth[m.slot];
      if (!growth || Math.abs(m.built - m.target) > 1e-4 || m.target <= 0) continue;
      const d = growth.dim;
      if (d.x !== m.x || d.y !== m.y || d.w !== m.w || d.d !== m.d) continue;
      const progress = preview ?? growth.progress;
      if (progress < 1 / SCAFFOLD_STEPS) continue;
      const protectedRoof = growth.mode === 'floor' && m.slot === 0 && this.arch.scaffoldAtBase;
      const score = growth.progress - (protectedRoof ? 1 : 0);
      if (best && score <= best.score) continue;
      const lot = growth.mode === 'width' ? this.wideningPlot(m, growth, masses, bounds, reserved, onLand) : null;
      if (growth.mode === 'width' ? !lot : !plotVisible(m, masses, protectedRoof ? FH : m.target * FH, m.slot)) continue;
      best = { m, lot, progress, score };
    }
    return best;
  }

  private wideningPlot(m: MassView, growth: Growth, masses: MassView[], b: Rect, reserved: WorkPlot[], onLand: (p: WorkPlot) => boolean): WorkPlot | null {
    const next = growth.extension ?? m;
    const w = Math.min(6, Math.max(4, next.w));
    const d = Math.min(6, Math.max(4, next.d));
    const front = m.y + m.d;
    const right = m.x + m.w;
    const x = next.x + Math.floor((next.w - w) / 2);
    const y = next.y + Math.floor((next.d - d) / 2);
    const extension = [
      { x, y: front, w, d },
      { x: right, y, w, d },
    ];
    if (next.y + next.d <= front) extension.reverse();
    const clear = (p: WorkPlot): boolean => p.x >= b.x0 + 1 && p.y >= b.y0 + 1
      && p.x + p.w <= b.x1 - 1 && p.y + p.d <= b.y1 - 1
      && !reserved.some((o) => plotOverlaps(p, o)) && !masses.some((o) => plotOverlaps(p, o))
      && onLand(p) && plotVisible(p, masses);
    const frontage = { x: b.x0 + 2, y: b.y1 - d - 1, w, d };
    const planned = (this.arch.scaffoldInFront ? [frontage] : extension).find(clear);
    if (planned) return planned;
    // Use open bays along the visible perimeter when the footprint adjoins a wing or a road.
    for (let at = b.x1 - w - 1; at >= b.x0 + 1; at -= 2) {
      const plot = { ...frontage, x: at };
      if (clear(plot)) return plot;
    }
    for (let at = b.y1 - d - 1; at >= b.y0 + 1; at -= 2) {
      const plot = { x: b.x1 - w - 1, y: at, w, d };
      if (clear(plot)) return plot;
    }
    return null;
  }

  private roofScaffold(m: MassView): WorkPlot & { z: number } {
    const base = m.slot === 0 && this.arch.scaffoldAtBase;
    const floor = base ? 0 : m.target - 1;
    const inset = insetAt(this.arch, m, floor);
    return {
      x: m.x + inset, y: m.y + inset, w: m.w - 2 * inset, d: m.d - 2 * inset,
      z: base ? FH : m.target * FH,
    };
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
  private layout(plan: Plan = this.plan ?? this.goal()): Layout {
    const sized = this.sized();
    const has = (i: number): boolean => this.standing(sized, i) && this.ready(i, plan);
    if (this.arch.row !== undefined) return this.rowLayout(this.arch.row, sized, plan, has);

    // Two wings on one face need room for both, plus a gap.
    const tw = has(3) || has(4) ? Math.max(plan.tw, 15) : plan.tw;
    const depth = (i: number): number => (has(i) ? plan.depth[i] : 0);
    const a = has(1) ? Math.min(plan.reach[1], tw - (has(3) ? 9 : 0)) : 0;
    const c = has(3) ? Math.min(plan.reach[3], tw - a - 3) : 0;
    const b = has(2) ? Math.min(plan.reach[2], tw - (has(4) ? 9 : 0)) : 0;
    const e = has(4) ? Math.min(plan.reach[4], tw - b - 3) : 0;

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
      td: tw,
      mastX: MAST_X,
      hut: { x: tw + side + 3, y: tw - 7 },
      bounds: { x0: -4, x1: tw + side + 9, y0: MAST_Y - COUNTER_JIB - 1, y1: pileY + 7 },
    };
  }

  /** Floors each slot's code calls for, and how far past the cap it goes. */
  private sized(): { floors: number; grow: number; files: number }[] {
    const arch = this.arch;
    return this.slots.map((_, i) => {
      const m = this.slotMetrics(i);
      // A tower in a row has to stand clear of the road it carries.
      const want = m.loc > 0 && arch.row === 'towers' ? floorsFor(m.loc) + 2 : floorsFor(m.loc);
      const floors = Math.min(arch.cap[i === 0 ? 0 : 1], want);
      // Floors past the cap turn into a wider footprint.
      return { floors, grow: want - floors, files: m.files };
    });
  }

  /** True if a slot has something standing, or code that calls for it. */
  private standing(sized: { floors: number }[], i: number): boolean {
    return i < this.slots.length && (this.slots[i].built > 1e-4 || sized[i].floors > 0);
  }

  /** The second wing on a face waits until the wall it leans on has grown wide enough for two. */
  private ready(i: number, plan: Plan | null = this.plan): boolean {
    return this.arch.row !== undefined || i < 3 || this.slots[i].built > 1e-4 || plan === null || plan.tw >= 15;
  }

  /** The sizes the code calls for. */
  private goal(sized = this.sized()): Plan {
    const has = (i: number): boolean => this.standing(sized, i);
    const each = (size: (i: number) => number): number[] =>
      Array.from({ length: MAX_SLOTS }, (_, i) => (has(i) ? size(i) : 0));

    if (this.arch.row !== undefined) {
      // Files, and floors past the cap, make a stretch longer. A road needs room between its towers to be seen.
      const extra = this.arch.row === 'towers' ? 4 : 0;
      const others = [1, 2, 3, 4].filter(has).length;
      const reach = each((i) => {
        const want = footprintFor(sized[i].files) + 3 * Math.floor(sized[i].grow / 3) + extra;
        return i === 0 ? Math.min(24, want + 3) : Math.min(Math.floor((MAX_ROW - 24) / others), 18, want);
      });
      return { tw: Math.max(9, reach[0]), reach, depth: each(() => 0) };
    }

    let tw = 9;
    if (sized.length > 0) {
      tw = Math.min(MAX_SIDE, footprintFor(sized[0].files) + 3 * Math.floor(sized[0].grow / 2));
    }
    if (has(3) || has(4)) tw = Math.max(tw, 15);
    return {
      tw,
      reach: each((i) => Math.max(6, footprintFor(sized[i].files) - 3) + 3 * Math.floor(sized[i].grow / 3)),
      depth: each((i) => (sized[i].files > 6 || sized[i].grow >= 4 ? 9 : 6)),
    };
  }

  /** The layout of a kind whose volumes stand in a row along x, all of them in plain view. */
  private rowLayout(
    row: 'wall' | 'towers',
    sized: { floors: number }[],
    plan: Plan,
    has: (i: number) => boolean,
  ): Layout {
    const depth = ROW_DEPTH[row];
    const stretch = (i: number): number => (has(i) ? plan.reach[i] : 0);
    // One wall has one height: that of its tallest part.
    const crest = Math.max(0, ...sized.map((s) => s.floors));
    const targets = sized.map((s) => (row === 'wall' && s.floors > 0 ? crest : s.floors));

    const tw = plan.tw;
    let left = 0;
    for (const i of [1, 3]) left -= stretch(i);
    const dims: Dim[] = [];
    let x = left;
    let right = tw;
    for (const i of ROW) {
      if (i === 0) x = 0;
      const span = stretch(i);
      if (span > 0) {
        const at = row === 'wall' ? x : x + ((span - TOWER) >> 1);
        dims.push({ slot: i, x: at, y: 0, w: row === 'wall' ? span : TOWER, d: depth, target: targets[i], door: -1 });
      }
      x += i === 0 ? tw : span;
      right = Math.max(right, x);
    }
    // Drawing and the crane take the main volume first.
    dims.sort((a, b) => a.slot - b.slot);

    const pileY = depth + 7;
    return {
      dims,
      targets,
      tw,
      pileY,
      path: null,
      td: depth,
      mastX: row === 'wall' ? MAST_X : ((tw - TOWER) >> 1) + 1,
      hut: { x: right + 3, y: depth + 4 },
      bounds: { x0: left - 7, x1: right + 8, y0: MAST_Y - COUNTER_JIB - 1, y1: pileY + 7 },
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
    const under = masses.filter((m) => m.x <= lay.mastX + 1 && lay.mastX + 1 < m.x + m.w);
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
      mx: lay.mastX,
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

  /** One crack per failing test, up to six, walking down the lower floors where they can be seen. */
  private rebuildCracks(): void {
    const previous = this.cracks;
    this.cracks = new Map();
    const count = Math.min(6, this.metrics.failingTests);
    const standing = this.layout(this.goal()).dims.filter((d) => d.target > 0);
    if (standing.length === 0) return;
    for (let n = 0; n < count; n++) {
      const d = standing[n % standing.length];
      let best: CrackPixel[] = [];
      let most = -1;
      // Part of a wall can be behind a wing. Try other places until most of the crack is in view.
      for (let attempt = 0; attempt < 12 && most < 0.8; attempt++) {
        const crack = this.crack(d, n, attempt);
        const seen = crack.filter((p) => !hidden(d, p, standing)).length / crack.length;
        if (seen > most) {
          most = seen;
          best = crack;
        }
      }
      const set = this.cracks.get(d.slot) ?? new Set<number>();
      for (const p of best) set.add(crackKey(p.face, p.u, p.z));
      this.cracks.set(d.slot, set);
    }
    for (const [slot, pixels] of this.cracks) {
      const old = previous.get(slot);
      if (!old || [...pixels].some((pixel) => !old.has(pixel))) {
        this.crackRevision++;
        break;
      }
    }
  }

  /** The pixels of one crack. Another attempt puts it somewhere else on the building. */
  private crack(d: Dim, n: number, attempt: number): CrackPixel[] {
    const seed = this.slots[d.slot].seed + attempt * 7919;
    // A tower in a row is open on its right face, where the road runs through.
    const face = this.arch.row === 'towers' || hash3(seed, n, 11) < 0.5 ? 0 : 1;
    // Where floors step in, a crack keeps to the width of the narrowest one.
    let inset = 0;
    for (let f = 0; f < d.target; f++) inset = Math.max(inset, insetAt(this.arch, d, f));
    const width = 2 * ((face === 0 ? d.w : d.d) - 2 * inset);
    const half = width >> 1;
    const height = d.target * FH;
    let u = 2 + Math.floor(hash3(seed, n, 12) * (width - 4));
    const from = Math.min(height - 2, 12 + Math.floor(hash3(seed, n, 13) * (attempt < 4 ? 30 : height)));
    const to = Math.max(1, from - 10 - Math.floor(hash3(seed, n, 14) * 14));
    const out: CrackPixel[] = [];
    for (let z = from; z >= to; z--) {
      out.push({ face, u: u - half, z });
      const r = hash3(seed + n, z, 15);
      const step = r < 0.3 ? -1 : r > 0.7 ? 1 : 0;
      if (step !== 0) {
        u = Math.max(1, Math.min(width - 2, u + step));
        out.push({ face, u: u - half, z });
      }
    }
    return out;
  }
}

/** A pixel of a crack: which face, how far from its middle, how high. */
interface CrackPixel {
  face: 0 | 1;
  u: number;
  z: number;
}

/** True if another volume stands between a pixel of this one's wall and the viewer. */
function hidden(d: Dim, p: CrackPixel, all: Dim[]): boolean {
  const x = p.face === 0 ? d.x + d.w / 2 + p.u / 2 : d.x + d.w;
  const y = p.face === 0 ? d.y + d.d : d.y + d.d / 2 - p.u / 2;
  return all.some((o) => {
    if (o.slot === d.slot) return false;
    // Allow for the roof.
    const top = o.target * FH + 8;
    // Toward the viewer, a point moves one unit along x and y and two pixels up.
    for (let t = 0.5; p.z + 2 * t < top; t += 0.5) {
      if (x + t >= o.x && x + t <= o.x + o.w && y + t >= o.y && y + t <= o.y + o.d) return true;
    }
    return false;
  });
}

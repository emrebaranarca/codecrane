# Adding a kind of building

Follow this to add one new kind. It is written for coding agents; a person can
follow it too. The brief you were given says what the building is and what kind
of project it is for. This file says how it is made.

## The files you change

Only these five. Leave everything else as it is: the shared code, the tests,
`README.md`, `PLAN.md`, other kinds. If you believe shared code has to change,
say so in your final message instead of changing it.

1. `src/site/arch/<kind>.ts`: the new building. One exported `Archetype`.
2. `src/site/catalog.ts`: an entry at the end of `KINDS` (label, and what it
   fits) and one at the end of `CATALOG` (the choices that have names).
3. `src/site/arch/index.ts`: import it and add it to the list.
4. `src/demo/gallery.ts`: an entry at the end of `ROWS`.
5. `scripts/render-buildings.ts`: an entry at the end of `SHOWCASE`.

A kind's name is one lowercase word, a to z. Comments and names are in English.
Install nothing and add no dependencies. Do not commit, push or switch branches.

## Read first

- `src/site/archetype.ts`: every hook a kind has, and what it is given.
- `src/engine/pixels.ts`: the drawing calls.
- `src/site/shapes.ts`, `draw-ground.ts`, `draw-props.ts`, `palette.ts`: what is
  shared. Use it before writing your own.
- Two or three finished kinds close to yours:
  - boxes with a roof and things in front: `market.ts`, `theater.ts`
  - round shapes: `observatory.ts`, `launchpad.ts`
  - moving parts, and a main building that is not a box: `funfair.ts`, `windmill.ts`
  - volumes in a row instead of a main building with wings: `bridge.ts`, `dam.ts`

## How drawing works

- The world is in units. `x` runs down to the right on the screen, `y` down to
  the left. A unit is 2 pixels across. `z` is in pixels, upward.
- A point lands at screen column `2 * (x - y)` and row `x + y - z`. A depth
  buffer decides what is in front, so the order of drawing does not matter.
- Two walls are ever seen: the left face (looks toward +y) and the right face
  (looks toward +x). Nothing on the far sides shows.
- Light: multiply a color by `L.top`, `L.left` or `L.right` with `shade`.
- A floor is `FH` = 8 pixels. `facade(m, floor, face)` returns a function of
  `(u, v)`: pixel column along the wall, pixel row within the floor.
- **`pb.box`, `pb.left`, `pb.right` and `pb.top` take whole units for `x`, `y`,
  `w` and `d`.** Half a unit draws holes, or nothing at all. Round positions such
  as the middle of a wing. For anything that moves smoothly, or is slanted or
  thinner than a unit, use `pb.point` with steps small enough to leave no gaps
  (0.25 units, 1 pixel of height).
- Mind the proportions: a floor is 8 pixels high and a unit only 2 across. Ten
  floors on a body 5 units wide is a needle. For something chunky, use a low
  `cap` (4 to 6) and a small `inset`. And the other way round: on the largest
  footprint a low body is a squat block with a tiny top. Roof, dials, wheels and
  other landmarks grow with the width.
- `pb.left(x0, x1, y, z0, z1, paint)` and `pb.right(x, y0, y1, z0, z1, paint)`
  take the end, not the size. Return `SKIP` from a paint to leave a hole.
- Something that has to look round on an upright plane is 2.4 pixels high for
  each unit across. For round solids use `turned`.

## What the building has to do

- **The main building is slot 0, wings are slots 1 to 4.** Each is a folder of
  the project. Wings lean on the two visible faces of the main building.
- **Floors are lines of code.** `cap` is the most floors for the main building
  and for a wing; past it, the footprint widens. The kind must look right with
  one floor on the smallest footprint (9 x 9) and with every floor on the
  largest (24 x 24), and while `built` is between 0 and `target`.
- **The roof closes the building.** Nothing covers the top of the last floor but
  what `roof` draws: without a `pb.top` over the whole of it you look inside.
- **`clearance`** is how far above the top floor your roof reaches, plus about 12.
- **It comes alive while someone works.** With `m.active` or `s.active`
  something clearly moves or lights up, driven by `m.time` or `s.time`
  (seconds). When idle it rests.
- **Cracks show.** They are drawn for you on box walls. If you use `shape`, pass
  `m` to `turned` so that they show on round walls too.
  Pixels your `facade` leaves out with `SKIP` (open air, clear glass) take no
  crack: where that is most of the wall, return `C.ink` for `m.cracks` yourself,
  as `greenhouse.ts` does.
- **An empty project has no buildings.** `s.masses` can be empty: look the main
  one up with `find` and draw what depends on it only when it is there. Things
  in `props` that stand on the building follow `built`, not `target`.
- **What moves has to be seen.** Something that flies or drives goes in front of
  the two visible faces, not through the middle of the building.
- **Always the same picture.** Never use `Math.random` or `Date`. Take choices
  from `m.traits` (`pick`, `chance`, `unit` with a key from `K`) and texture
  from `hash3(seed, a, b)`.
- **Thousands of variations.** 8 palettes of 5 wall colors each, one or two more
  named choices in the catalog, and at least four more traits that are not
  named: window shape, roof variant, paving, trees, extras. Every named option
  must change the picture. Every palette says in a few words what kind of project
  it suits: `{ name, fits }`, not only a name.
- `fits` in `KINDS` must not claim what another kind already claims.

## What makes it good

- You can tell what it is at a glance, at 200 pixels wide, from the silhouette.
  One bold main idea, not ten small ones.
- The most recognizable part is on the roof or high up, and faces the viewer.
  Wings hide the lower part of both walls of the main building.
- The ground is part of it: paving, water, rails, gardens. Use `drawGround` with
  your own `yard`, and `drawSurroundings` for trees.
- The pile (`s.pile`) is where the crane picks up material. Draw one of
  `drawCrates`, `drawBricks` or `drawLogs` there, and keep the spot clear.
- Flat tones and clean edges. No noise for its own sake, no gradients.
- Wings look like they belong to the main building, and are not all the same.
- Short code in the style of the other kinds. A comment says why, not what.

## Check it

Run all of these, and fix what they find:

```
npx tsc --noEmit
npm test
node scripts/render-buildings.ts <kind>.png <kind>
```

Where a sandbox forbids local servers, `npm test` can hang or fail for that
reason alone; run `node --test "src/site/*.test.ts"` instead.

The last of the three draws the kind in eight states: five sizes, working and idle, with
failing tests, and half built. **Open the picture and look at it.** Compare it with the
same picture of a finished kind. Look for parts that float, clip or have holes,
for a roof that hides behind another, for something unreadable. Improve it and
draw it again, at least three rounds. Delete the pictures when you are done.

The tests check what can be measured: nothing is cut off at the edge, the
picture is at most 264 pixels wide, the same project gives the same pixels,
different projects differ, every named option changes the picture, and failing
tests can be seen. Never change a test to make it pass.

## Say when done

Which checks you ran and what they printed, what you changed after looking at
the picture, and what you are not happy with.

## Large projects

The engine extends the plot with a settlement once the project passes 5,000
lines. Your ground and prop hooks still receive the original bounds and
building masses. Row kinds get a quay in front of their row.

Annexes use the wing façade and roof on compact boxes. The engine adds
glazing to open or blank walls, and uses a simple roof in the sampled roof
color if the wing roof is too large or leaves the box open. The engine skips
the kind's inset, shape, trim, ground and prop hooks for the annex itself.

Use the optional `annex.facade` or `annex.roof` if a wing finish needs a
different treatment at this scale. Castle supplies compact battlements,
and bridge puts pitched roofs on its waterfront buildings. An annex has a
wing slot number (1 to 4), sides of 3 to 6 whole units and up to five floors.
Keep an annex roof within its footprint and at most 16 pixels above its
last floor. Row props can use `s.settlementQuay` to leave the front edge clear.

## Scaffolds and deliveries

The engine places scaffolds for the next floor, wider footprint or annex,
and draws session deliveries beside the crane pile. Keep the roof and the
kind's main feature in their usual drawing hooks. Set `scaffoldAtBase` if
the main roof carries a feature that a roofline scaffold would obscure.
Use `scaffoldInFront` when ground props occupy the area where widening would
otherwise be staged. Ground work starts at the footing and can reach two
storeys before completion. Leave room for deliveries on the +x side of the
pile, starting about five units from its origin. Use `workGround(s, x, y)`
to exclude water, tracks, and other unbuildable ground. `deliveryStrip(s)`
can move the yard and truck to a dry area or supply a quay joined to land.
`node scripts/render-progress.ts <out.png> <kind>` shows the scaffold stages
and two delivery loads on the same plot.

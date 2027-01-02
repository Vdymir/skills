# Bob

`bun SK/bob.ts spec` is the language in one page: read it once. `spec loft`, `spec subsurf` and so on explain one word. What follows is what that page does not say, learned with whole vehicles.

Every file sees the ones before it, in the order of their names. What starts with `_` is not a part of the vehicle, and everything else that has a shape is. What two files need goes in a `00-` file, because `--parts` reads all of those and then any file can be looked at alone.

## The kit

`00-kit.pipe` is the same in every vehicle. Read its comments, and add to it only what any vehicle could use.

| Piece | For |
| --- | --- |
| `from_side(pts, x0, x1)`, `from_front(pts, y0, y1)`, `from_above(pts, z0, z1)` | A plate or a cutter from an outline as you read it on that picture |
| `slab(pts, x0, x1, b)` | The same plate from the side, with its edges broken |
| `both(half)`, `ring(half)`, `span(half)` | The other half of an outline, of a section, of the line of a tube |
| `sides(pts)` | The same outline once on each side, such as two lamps |
| `pair(p)`, `other(p)` | A part with its other side, and only the other side |
| `line(pts, wide)`, `inward(pts, d)` | A groove along an outline, and the same outline smaller with the same points, for a loft |
| `arc(x, y, r, a, b, n)`, `around([(y,z,r),…])` | Points of an arc, and the line around a few circles: an engine cover, a belt |
| `at(y, CURVE)`, `places([CURVE,…])` | The value of a curve at a place, and every place where one of them bends: a skin needs a section at each |
| `panel(rows, t)` | A smooth shell through a few rows of points: fairings, tanks, mudguards |
| `lathe(pts, y, z)`, `aim(p, a, b)` | What turns around an axis along X, and a thing made along Z that goes from a to b |
| `bar(pts, r)`, `coil(a, b, r, wire, turns)`, `bolt(r)`, `bolts(r, x, pts)` | Bent tubes, springs and screws |
| `chain(x, c, d, r, q)`, `chain_links(…)` | The plates of a chain around two sprockets, and what is between them |
| `soft(p)` | Thin tubes with few sides look round. Over the material: `soft(chrome(…))` |
| `paint`, `plastic`, `gloss`, `metal`, `dark_metal`, `alloy`, `polished`, `chrome`, `rubber`, `leather`, `cloth`, `window`, `clear`, `red_lens`, `white_lamp`, `red_lamp`, `amber_lamp` | How it looks. A second paint or lamp has a name of its own: `paint(roof, BLACK, "roof_paint")`, `red_lamp(part, "brake_light", 1.5)` |

Colors are what a color picker shows, from 0 to 1 or as `"#b3202a"`, and not linear light. `PAINT` and `HIDE` are on the page of each vehicle.

`Q = 1` is a coarse model in half of the time, for the first looks.

## A skin with volume

For the body of a car, a tank, a seat, a helmet: sections along Y, and `subsurf` makes them smooth.

```pipe
HALF = [(-1.0,0.30),(-0.5,0.42),(0.0,0.45),(0.6,0.43),(1.0,0.34)]
TOP = [(-1.0,0.45),(-0.5,0.56),(0.0,0.62),(0.6,0.64),(1.0,0.55)]
def slice(y, t) = ring([(0,y,0.20+t), (at(y,HALF)-t-0.03,y,0.20+t), (at(y,HALF)-t,y,0.24), (at(y,HALF)-t,y,0.40), (at(y,HALF)-t-0.02,y,0.43), (at(y,HALF)*0.6,y,at(y,TOP)-0.02-t), (0,y,at(y,TOP)-t)])
def shrink(pts, by, y, z) = [(p[0]*by, y, z+(p[2]-z)*by) for p in pts]
def hull(t=0) = loft([shrink(slice(-1.0,t),0.2,-1.02+t,0.33), shrink(slice(-1.0,t),0.6,-1.015+t,0.33)] + [slice(y,t) for y in linspace(-1.0,1.0,9)] + [shrink(slice(1.0,t),0.6,1.015-t,0.38), shrink(slice(1.0,t),0.2,1.02-t,0.38)]) | subsurf(Q)
```

- **Curves are what a blueprint draws**: half of the width from above, the top, the floor and the crease from the side. Keep them as `(y, value)`, so that you read each number on the grid.
- **Every section has as many points and in the same order**: from the middle of the bottom, out and up to the middle of the top.
- **Two points close together are an edge**, and far apart they are a soft corner. A centimeter is crisp.
- **The skin passes a bit inside of its points.** Measure on the grid, and not on the numbers.
- **Small rings close both ends**, at 60% and 20%. One large face there wrinkles.
- **A point out of its curve breaks the highlight.** Move it by 3 mm and look at the reflection, and not at the outline.

## Layers

`t` is how far inside of the skin a layer is. Everything that follows the shape comes from the same function, so a change of the shape moves all of it:

```pipe
LAMP = [(0.12,0.34),(0.24,0.35),(0.26,0.41),(0.14,0.40)] | fillet2d(0.012, segs=3)
_cut = pair(from_front(LAMP, -1.3, -0.8)) - hull(0.06)
body = paint(hull() - _cut)
housing = gloss(pair((from_front(line(LAMP | offset2d(0.003), 0.006), -1.3, -0.8)) * (hull(0.001) - hull(0.06)) + from_front(LAMP | offset2d(0.003), -1.3, -0.8) * (hull(0.054) - hull(0.060))))
lens = clear(pair((hull(0.002) - hull(0.006)) * from_front(LAMP, -1.3, -0.8)))
bulb = white_lamp(pair((hull(0.030) - hull(0.036)) * from_front(LAMP | offset2d(-0.02), -1.3, -0.8)))
```

- **Cut an opening from where its surface is seen the most from the front**: the windshield and the rear window from above, side windows from the side, lamps from the nose or the tail. Cut from another side its walls are long and crooked.
- **Fill it with the same outline**: a lens, a seal or a housing fits without a measure.
- **Glass goes 1 cm under its frame.** When it ends where the frame ends, light comes in between in the far levels.
- **A gap between panels** is `line(DOOR, 0.005)` cut down to an inner skin, `… - (_gaps - hull(0.014))`, with something black below. End it at a window, at an arch or at another gap, and never in the air.
- **Never use `offset()` or `solidify` on the skin.** They are slow and leave it open. For a wider cutter, such as the floor of a gap, grow its outline with `offset2d`: the same shape comes out more than ten times faster.
- **Two skins that are almost parallel ripple where they cross.** Let the cabin go on below the hood with its own slope, so that they cross at a clear angle.

## Shells

`panel` is for what is thin and seen from both sides. Each row is a line that the eye follows: the lower edge, the crease, the shoulder, the middle. Four or five rows with five to eight points are enough, and more of them make dents. Keep both directions the same in all the rows, and give it 3 to 5 mm.

For mudguards and covers that follow a circle, compute the rows with `cos` and `sin`.

## Traps

- **A name that is written twice is not an error.** Of two functions Bob keeps the first one, and of two parts the last one. The tools tell you, so read what they print. With other agents give your functions a prefix.
- **A function sees the names of whoever calls it.** Sizes go in capitals and parameters in lower case, so that they never meet. Where a parameter is called `x`, write `axis="x"`.
- **`A + B - C` also cuts A.** Write `A + (B - C)`.
- **`join([...])` for pieces that do not touch**, and `add` or `+` for the ones that do. Without it there is a warning for loose pieces.
- **`bevel(vertical)` and the others go by the axes.** Break the edges before you turn the part.
- **`loft(…, closed=true)`** closes a ring: a tire, a rim.
- **`inst(part, at=[...])` leaves the first one where it was**: `del("part")` after it.
- **A cutter passes right through.** `box(2, 2, 2, at=(0,0,0))` is half below the ground.
- **Two faces on the same plane flicker.** Leave a millimeter, or sink one in the other. `measure.ts` names both.
- There is no `[::-1]`, no `f(*p)` and no `in` outside of a `for`. `back(list)` turns a list around. Angles of `sin` are radians: `sin(radians(20))`.
- `text3d` has block letters. Names of your own, and never a brand.
- A mistake says its file and its line. When the one that fails is in the kit, it also says which part called it, and `needs DUCT` is a size that nobody wrote.

## When something looks wrong

| You see | It is | Do |
| --- | --- | --- |
| Waves where two skins meet | They are almost parallel | Give one of them more slope under the other |
| A reflection that breaks | A point out of its curve, or two that should be one edge | Move it by 3 mm |
| Wrinkles at the nose or the tail | One large face closes it | Two small rings |
| An opening with long crooked walls | It was cut from the wrong side | Cut it from the view that sees it from the front |
| A thin triangle of light between two parts | One ends exactly where the other does | 1 cm under it, and also toward the hole |
| Pink with `--backs` | An open part, or a hole without its lining | `measure.ts` says where. Close it, or put a wall behind |
| Lime inside of the outline | There is nothing there | A lining or a black block behind |
| A surface that flickers or changes of color when you move | Two parts on one plane | A millimeter between them |
| The wheel gets into the body when it steers | The well is as deep in front as at the back | Carry it further in |
| A thin part that breaks or loses its shape in `low` | It is under the error that this level allows | A closed skin of 5 mm or more, a stripe that goes 8 mm into what it lies on, or its material in `keep` |
| A lamp behind a red lens looks brown | The glass darkens it | Let the lamp come out through the glass, and keep the lens as a ring around it |
| It looks right but not like the reference | A radius or a proportion | Crop the same corner of both, and measure on the grid |

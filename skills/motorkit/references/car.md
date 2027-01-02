# Cars

Two whole cars, in some 250 lines each. Copy the closest one, and keep its order and its names:

- `examples/coupe`: a long hood, a rear window that lies down, a lid for the trunk, thin lamps and a spoiler on the tail.
- `examples/hatch`: a short nose, a steep rear window in a door, round lamps, black arches and a roof of another color.

## Its page of sizes

Everything that you read on a picture is in `00-layout.pipe`. `00-skin.pipe` turns its lines into the body, `hull()`, and the cabin, `cabin()`, and the other files hang from both. Change the page in this order, and look with `--grid` after each step:

1. **Wheels**: `WHEEL`, `TIRE`, `RIM`, `TRACK`, `FRONT`, `REAR`, and the same numbers in `vehicle.json`. Wells, brakes, skirts and the rear bench follow.
2. **The body**: `TOP`, `FLOOR` and `CREASE` from the side, and `HALF` from above. The ends of `HALF` are the nose and the tail. Plates, splitter, exhaust and spoiler follow. Give each curve a point wherever it bends, and start and end all four at the same places.
3. **The cabin**: `ROOF`, `WIDE` and `LEAN`, with `BELT` a few centimeters under the skin all along. The cabin has to dive into the skin in front and behind, at a clear angle.
4. **The windows**, and `COWL`, the foot of the windshield. Dashboard, cowl and wipers hang from it.
5. **Lamps, intakes, plates and exhaust**, from the front and from behind. Housings, lenses and slats follow. `both()` is one shape from side to side, and `sides()` is the same shape once on each side.
6. **The lines**: door, post, handle, hood, trunk, flap, and the gaps of the bumpers, `BUMPER_F` and `BUMPER_R`.
7. **`HIP` and `MIRROR`**: the cushion of the driver and the left mirror. Seats, steering wheel and inner mirror follow.

These find their place alone but keep the shape of the example until you change them: spoiler, cowl, wipers, mirrors, handles, spokes, dashboard, seats and bench.

Another kind of body changes something more:

- **A steep rear window**, in a hatchback, a wagon or a van: start from `examples/hatch`. Its rear window and the door of its trunk are outlines from behind, in (x,z), that `windows()` and the gaps cut with `behind`. `ROOF` goes on almost level until `ROOF_END` and falls there in some 25 cm. Everything behind the door moved back by 42 cm is a wagon, and only the page and `vehicle.json` change.
- **Two doors to each side**: a second outline in the gaps, a second post and a second handle.
- **Two colors**: what has the second one is an outline too, such as `ROOF_ZONE`. Cut it from the body, and give it to `paint(part, BLACK, "roof_paint")` with a millimeter between both.

## Usual sizes, in meters

| Part | Size |
| --- | --- |
| Wheelbase, width, height | 2.5 to 2.7, 1.70 to 1.85, 1.25 to 1.45 |
| Width with the mirrors | 0.12 to 0.18 more. The limits of `vehicle.json` count them |
| Tire: radius, width | 0.31 to 0.34, 0.20 to 0.26 |
| Gap between tire and arch | 0.03 to 0.05. Measure it with the wheel turned |
| Floor over the ground | 0.10 to 0.16 |
| Radius of an edge: modern, boxy, bumper | 0.06 to 0.12, 0.02 to 0.04, 0.03 to 0.06 |
| Glass under the paint, lens under the paint | 0.004, 0.002 |
| Gap between panels | 0.005 wide, 0.014 deep |
| Flare over the side | 0.03 to 0.06 |

## What makes each part right

1. **Body and cabin** are two skins, `hull()` and `cabin()`. Compare side and front until the outline matches. Nothing else counts yet.
2. **Glass.** The pillars are what is left between the windows: measure their thickness. A black post splits the side window where the door ends.
3. **Bumpers.** When the reference has them as separate pieces, make them separate skins with their own curves, a gap on top and the body inside of them under that gap. A box car with its bumper melted into the body is never recognizable.
4. **Flares.** A wide one is a ring around the well, cut by the skin from inside. A soft one is part of `HALF`. Its front and rear ends decide the stance as much as its width.
5. **Lamps.** Outline first, then depth: a dark housing, the reflector or the bar of light with its own name, and the lens on top. Round reflectors inside of a clear rectangular lens are half of the face of an old car.
6. **Intakes.** One hole for each, with real depth and something inside: a radiator, slats, a mesh. Flat black looks like a sticker.
7. **Gaps, handles, flap.** They give the size of everything else.
8. **Wheels.** Rim, spokes, disc and caliper. Count the spokes and see whether they come in pairs. The caliper does not turn: it goes in `steer_…`, and the rest in `wheel_…`.
9. **Wing, mirrors, exhaust, plates, wipers, badges of your own.**
10. **Inside.** Dashboard, seats, wheel and lining, only as far as the glass lets you see. Darker than you think.
11. **Below.** A black floor from bumper to bumper and a liner in each well. Look from 5 cm over the ground, where a crash puts the camera: nothing of the other side may show.

## Three agents

| Agent | File | Parts | Triangles in the draft |
| --- | --- | --- | --- |
| Skin | `10-body` | Body with every cut, glass, seals, gaps, mirrors, spoiler, bumpers, flares | 55,000 |
| Trim | `12-trim` | Lamps, intakes, splitter, diffuser, exhaust, plates, handles, wipers, cowl, floor, liners | 35,000 |
| Wheels and cabin | `30-wheels`, `20-cabin` | Tires, rims, discs and calipers. Seats, dashboard, steering wheel, lining | 40,000 |

Names that the others need: `tire`, `rim`, `nuts`, `disc` and one `caliper_…` for each wheel, and the lamps `head_light`, `tail_light`, `brake_light`, `reverse_light` and `indicator_…`.

## Proportions that go wrong

- **The tail higher than the nose.** Draw the line under the glass on both pictures and compare its angle.
- **The roof.** Its highest point is usually over the driver, and not in the middle.
- **The wheels too small or too deep.** The tire sits 1 to 3 cm inside of the flare.
- **The corners of the bumper.** From above the front is an arc: 15 to 25 cm between its middle and its corner.
- **The side is not upright.** Glass leans in by 20° to 30°, and the doors by 2° to 5° below the crease.

When the physics gives a shorter car than the reference, shorten the overhangs and keep the cabin. When it gives a wider one, widen the flares and keep the glass.

---
name: motorkit
description: Model cars and motorcycles as code with Bob, close to reference pictures and light enough for phones, and put them in a Three.js game with their wheels, steering and lamps working. Use to create a vehicle, to make an existing one look more like a reference, or to fix its highlights, holes, glass, moving parts, shadow, weight or far version.
---

# MotorKit

A vehicle here is a few text files that [Bob](https://github.com/bndrwe/bob) turns into solids in seconds. One page of sizes decides where everything goes, and the parts hang from it. So nobody starts from nothing: copy an example, change its page, and there is a whole vehicle of another size. Then replace what gives it its character.

Work in the user's language. Everything is your own work: pictures guide the eye, and no mesh, logo or brand name of somebody else goes in. Physics decides the size. The model fits inside of it and never changes it.

SK is the `scripts` folder beside this file. The first time run `bun install` beside this file. It needs [Bun](https://bun.sh) and Chrome, or Chromium from `bunx playwright-core install chromium`. Bob downloads itself the first time.

| In the folder of a vehicle | What it has |
| --- | --- |
| `vehicle.json` | Triangles of each level, limits of physics, what moves, cameras |
| `parts/00-kit.pipe` | Ready made pieces and materials, the same file in every vehicle |
| `parts/00-layout.pipe` | The page of sizes: colors, wheels, lines read on the pictures, and the places where two files meet |
| `parts/00-skin.pipe` | In a car, what turns those lines into its skin: the same file in every car |
| `parts/10-…` to `80-….pipe` | The parts |
| `parts/90-joints.pipe` | What the game moves, by name |

Meters, **Z up, the nose toward −Y, the left side at +X**, and the ground at z = 0. Use these axes everywhere: the tools turn them for the game.

## Steps

1. **Read the job.** Find where the vehicle shows up, from how far, on which devices, and how many at once. Find what physics already fixed: wheelbase, tires, width, ground clearance. Look at the budget of triangles and at the tests that the old model has to keep passing. Save pictures of the old model before touching it.
2. **Read the reference.** Follow [pictures](references/pictures.md): first its license, then the views, then a list of differences ordered by how much they show in the game. Share that list before modeling. Without pictures, write one page with the style, the sizes and five things that make it recognizable.
3. **Copy the closest example with all of its parts**, `examples/coupe`, `examples/hatch` or `examples/bike`, and change only `vehicle.json` and `00-layout.pipe`. Read each number on the pictures with `--grid`: the wheels on the green circles and the body inside the pink box. The parts follow, so in a few minutes there is a complete vehicle with the right stance and outline. Take your time on this page, because it decides the vehicle, and run `measure.ts` before going on.
4. **Write down what still belongs to the example.** That list is the work. Brakes, bolts, chain, cables and cabin can stay when nobody will notice. The face, the line of the side, the wheels and the tail cannot.
5. **Replace it part by part** with [bob](references/bob.md) beside you, in the order of [cars](references/car.md) or [motorcycles](references/motorcycle.md). First simple shapes for the whole list, then look at the whole vehicle, and only then the detail. When most of the parts are new, [share the work](#share-the-work).
6. **Compare crops** of the same corner beside the reference, from every camera, and make a second pass. This pass is what separates a toy from a vehicle.
7. **Build.** `bun SK/build.ts vehicle/` writes the levels and `bun SK/measure.ts vehicle/` has to end with "All fine". See [finish](references/finish.md), and look at `low` before you call it done.
8. **Put it in the game** with [game](references/game.md). Look at every level in its light, from almost the ground, with the brakes on and the steering at its end. Run the tests that the old model passed.
9. **Deliver.** Show before, after and the reference from the same cameras, with the triangles and the weight of each level. Say what is still different and what was not checked.

## Share the work

Alone is the fastest way for a vehicle that looks like an example: one agent that read this skill for the first time turned the coupe into the hatchback in 14 minutes, guides and checks included. With most of the parts new, three agents work at the same time, one file or two each and never the same one: see the table in [cars](references/car.md#three-agents) and [motorcycles](references/motorcycle.md#three-agents). You keep `vehicle.json`, the page of sizes and `90-joints.pipe`.

**Nobody polishes a third that has not been seen with the others.** Three agents that did needed an hour for one motorcycle. So there are two rounds:

1. **Shapes, in some ten minutes.** The example with its new page is already there. Each agent replaces its parts with simple shapes of the right size and with their final names. You join them, look, and correct the page of sizes.
2. **Detail.** Each agent goes on beside the real parts of the others. Then you join everything again and send back crops of what falls short.

Tell each one:

- the folder, its files, and to read this skill, `00-kit.pipe` and `00-layout.pipe` first;
- the names that its parts must have, because `90-joints.pipe` and the game look for them, and a prefix for its own functions, such as `_e_`;
- where its parts end and the ones of the others begin, in meters, and who holds what;
- how many triangles it may spend, and the pictures or the page of style;
- to look at its own file with `--parts 20-engine --tag engine`, to finish with `measure.ts --parts 20-engine` in "All fine", and to report a wrong size of the page instead of changing it or going around it.

## The tools

```sh
bun SK/studio.ts vehicle/                                        # every camera, in studio/now/sheet.jpg
bun SK/studio.ts vehicle/ --ref pictures/ --grid                 # the reference on the left, and a ruler over it
bun SK/studio.ts vehicle/ --parts 10-body --tag body             # one file alone, in its own folder
bun SK/studio.ts vehicle/ --look 'lamp:2.6,-5,0.9:0.6,-1.9,0.6:8'   # from:to:field of view
bun SK/studio.ts vehicle/ --ref pictures/ --crop 'front34:60,210,330,206'   # the same corner of both, enlarged
bun SK/studio.ts vehicle/ --move 'steering:25|fork:0.04' --lit   # turned, pressed and with its lamps on
bun SK/studio.ts vehicle/ --tag b --since a                      # also changes.jpg, what moved since tag a
bun SK/studio.ts vehicle/ --backs                                # pink is open or inside out, and lime lets you see through
bun SK/studio.ts vehicle/ --built build/ --level high,low,far --light sun   # what the game gets, and its shadow
bun SK/measure.ts vehicle/                                       # what is wrong, where, and the camera that sees it
bun SK/measure.ts vehicle/ --count                               # the triangles of each part
bun SK/measure.ts vehicle/ --pixel 'front34:512,300'             # which part is there
bun SK/bob.ts spec                                               # the language, and `spec loft` for one word
bun SK/photos.ts pictures/photos.json                            # where real photos were taken from
```

They write to `studio/` and take seconds, and `--help` explains each one. Keep that folder, `build/` and the pictures of the reference out of the repository.

## What costs the most time when it is skipped

- **The page of sizes.** Three agents with a wrong page make three wrong parts.
- **Seeing it whole.** An ugly vehicle that is complete teaches more than one perfect wheel.
- **Compare crops, not whole pictures.** The same corner of both, enlarged, shows more than ten full views.
- **Change one thing and look.** A look takes two seconds.
- **Ask which part it is.** When a patch looks wrong, `--pixel` names it. Most wrong fixes come from blaming the wrong part.
- **Stop at the distance of the player.** A flaw that only shows at ten times the zoom of the game is not a flaw.

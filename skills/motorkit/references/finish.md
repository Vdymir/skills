# Finish

## How it looks

The materials of `00-kit.pipe` are right for a start. What counts is their kind, because `build.ts` and the game look at it:

| A material with | Is | In the game |
| --- | --- | --- |
| `clearcoat=1` | Paint | One draw with its own name, with flakes, and its color can change |
| `emission` | A lamp | One draw for each name. `brake` in the name also shines from far away |
| `alpha` | Glass | One draw for all of it |
| Anything else | Trim | One draw for all of it |

So use few names for paint and lamps, and as many colors of trim as you like. A vehicle has 10 to 15 draws.

- **Most of the color of a car is what it reflects.** Judge the paint with the surroundings of the game and not with a white light. If it looks like plastic, the surroundings are too even: they need a bright sky and a dark ground.
- **Leave the paint as clean as the reference.** Stripes that hide a good shape make it look like a toy. A second color is a second `paint` with a name of its own, such as the black roof of `examples/hatch`.
- **Black is not 0.** Plastic is a dark gray and rough, rubber is darker and rougher, and only gloss is nearly black.
- **Glass** has an alpha of 0.5 to 0.8. What sells it is the reflection, which stays bright.
- **Head lamps** need a bright reflector and a dark housing. **Tail lamps** need a red lens that is visible when they are off. Everything red stays darker than a lit brake: players brake when they see it. An emission of 1.5 is a bright red, and most games draw more of it in orange.
- **Chrome, metal and black side by side** are what makes an engine or a wheel look real. One gray for all of it is a toy.
- Lean the glass of the mirrors up by a few degrees. They show the horizon then, and not the road.

## Levels

You model once. `build.ts` does the rest in some ten seconds:

1. It leaves out the faces that nobody can see from any side, such as the inside of a hub.
2. It darkens the corners where little light comes in. That is what gives depth to an engine, and you do not have to paint it.
3. It joins everything that shares its joint and its kind, so there are few draws.
4. It takes out the triangles that change the shape the least, until each level fits in its number. It says how far a surface moved, which is the size of what that level can lose.
5. `far` is one piece with dark glass, wheels that do not turn, and only the brakes as lamps. When they are behind a lens, all of it shines.

| Level | Seen from | Triangles | The coupe | The hatchback | The roadster |
| --- | --- | --- | --- | --- | --- |
| high | the garage, 3 m | 90,000 | 511 KB, exact | 546 KB, exact | 769 KB, 1 mm |
| medium | the chase camera, 6 m | 50,000 | 286 KB, 1 mm | 302 KB, 1 mm | 480 KB, 2 mm |
| low | the same on a slow phone | 25,000 | 163 KB, 3 mm | 173 KB, 3 mm | 263 KB, 4 mm |
| far | 30 m or more | 4,500 | 66 KB, 21 mm | 70 KB, 19 mm | 78 KB, 14 mm |

- **These are ceilings, and one vehicle on screen.** With twenty cars, the far version and instancing matter more than any of them. The weight is compressed, as a server sends it.
- **Model with 120,000 to 200,000 triangles in the draft** and let the levels find theirs. When a level looks poor, look at `measure.ts --count`: the waste is usually in a hidden part, in a bolt with 40 sides or in a tube with too many steps.
- **What `low` breaks first**: letters, stripes of less than 6 mm, thin plates and wires. `"keep": ["plate_ink"]` in `vehicle.json` saves every triangle of a material in the near levels. Use it for letters and little else, because the others pay for it.
- Look at the far version at its real size, which is some 60 pixels, and beside the near one at the distance of the change.

## What `measure.ts` says

| It says | Do |
| --- | --- |
| A part is open | Close it, or end it inside of another one |
| A name is in two files | Another name for one of them: only one counts |
| A part needs a name that is not there | Write that size on the page, or correct its name |
| A part goes over the limits | Smaller, or ask whether the physics may change |
| A wheel is not where the physics has it | The page of sizes and `vehicle.json` have to say the same |
| Two parts share a surface | A millimeter between them, or one inside of the other |
| A piece hangs in the air | Sink it 3 mm in what holds it, or give it an arm. With `--parts` what holds it may be in another file |
| A joint hits something | Move the part, or lower `most` to what the game uses |
| In each other at rest | Right for a shaft in its bearing, and wrong for a caliper in its rim. Read that line every time, because nobody else can tell |
| A tire is inside of something | End that part before the tire. The usual one is a splitter, a gap or a mudguard |
| A motorcycle leans too little | Bring in the part that it names, or raise it |
| A hole, where a back is in sight | See it with `--look` from that side and `--backs`. It needs a lining |
| The outline is far from the best one | That level has too few triangles for so many parts |
| A level is older than a part | Build again: what you are measuring is the vehicle of before |
| Its shadow lets light through | A slit that only this level opened: sink one part deeper in the other, as far as that level moves its surfaces |

Each problem that an eye can judge comes with its `--look`, ready for the studio. Use `--holes`, `--leaks` and `--ground` when a vehicle is different on purpose, and say why in your report.

## Shadow

The far version casts the shadow of the near ones, which then cost half: `castShadowFrom` in [game](game.md). So its outline and its slits are the ones that count.

## Pictures in Blender

For a menu or a poster, when the browser is not enough. Import `high.glb`: names, joints and axes arrive right, with the nose toward −Y.

- **The darkening is in the color attribute `Color`.** Multiply it with the base color.
- **Cycles draws both sides of a face.** For thin parts that only have a front, mix the material with a *Transparent BSDF* and use *Backfacing* as the factor.
- Every sheet of glass spends one transparent bounce. Raise them to 32.

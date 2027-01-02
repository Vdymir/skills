# Motorcycles

A car is one skin with holes. A motorcycle is panels, tubes, an engine and a rider, and you see between them. `examples/bike` is a whole one, without a rider. Keep its names.

## Its page of sizes

`00-layout.pipe` has the lines and the places, and the other files hang from them. Change it in this order, and look with `--grid` after each step:

1. **Wheels**: `FRONT`, `REAR`, and the radius, the width and the rim of each one. Tires, rims, spokes, mudguards and the arm follow. The same numbers go in `vehicle.json`.
2. **The fork**: `RAKE`, `OFFSET`, `LEG` and the heights of the clamps. Model it upright with the axle at the origin: `lean(part)` puts it in its place, and `spot(x, behind, along)` does it with one point. Then the axis of `steering` and `fork` in `vehicle.json` is `[0, sin(RAKE), cos(RAKE)]`.
3. **The bars, the lamp, the clocks and the mirrors**, as points.
4. **The tank** from above and from the side, and the frame as the lines in the middle of its tubes.
5. **The engine**: `CRANK`, and `LEAN` for its cylinders. Model them upright, and `tilt()` leans them.
6. **The exhaust, the arm, the shocks and the chain.** `CHAIN_X` stays 2 cm out of the rear tire, and `ARM_X` out of the chain: a wider tire moves both.

What follows the page and fits nearly any motorcycle: wheels, brakes, chain, fork, arm, shocks, bars, switches, levers, clocks, lamps, mudguards, mufflers and pegs. The skin of the tank follows its three curves too.

What gives a motorcycle its character has numbers of its own in its file, and is what you replace: the line and the pads on the tank, the seat with its rail, the side covers, the engine with its intake, and the stand. After a large change of the page look at them first, because they stay where they were.

## Usual sizes, in meters

| Part | Size |
| --- | --- |
| Between axles, height of the seat | 1.36 to 1.45, 0.78 to 0.85 |
| Tire radius, width: front, rear | 0.30 to 0.32, 0.12, 0.16 to 0.20 |
| Rake of the fork | 24° to 26° |
| Between the legs of the fork | 0.20 to 0.22 |
| Width: fairing, tank, bars, mirrors | 0.48, 0.34, 0.74, 0.80 |
| Mudguard over the tire | 0.015 to 0.03 |
| Lowest point, with the suspension down | 0.12 to 0.16 |

Tires are round from side to side, because the motorcycle leans on them. Write the largest lean of the game as `"lean": 48` in the limits of `vehicle.json`, and `measure.ts` says what touches the ground before that.

## What makes each part right

1. **Wheels and the line of the fork.** Everything hangs from them: rake, distance between axles, and where the steering head is.
2. **The line from above the lamp to the tail**: screen, tank, seat, tail. Its dips and peaks are what makes a motorcycle recognizable from the side.
3. **Tank, seat and tail** as skins with volume, and mudguards, covers and fairings as `panel`. See a fairing as layers and not as one shell: cheek, blade, flank, belly, each one over the next with a dark gap of 5 to 15 mm. One single slab is the most common mistake.
4. **The face.** Lamps are deep and dark, with a bright reflector. Around them go the clocks, the keys, the indicators and the hoses.
5. **Frame, engine, arm.** In a naked one the engine is half of the picture: cylinder with its fins, head, covers with bolts, carburetor or injection, hoses, exhaust with its curve. In a faired one a dark block with a few round covers is enough.
6. **Fork, brakes, chain, sprockets, spring, pegs, levers, cables.** Small, metallic and in the right place: this is what makes it look real.
7. **Rider.**

## Three agents

| Agent | File | Parts | Triangles in the draft |
| --- | --- | --- | --- |
| Body | `10-body`, `12-lamps` | Tank, seat, tail, covers, mudguards, rails. Lamps, clocks, indicators, plate | 55,000 |
| Engine | `20-engine`, `22-exhaust`, `24-frame` | Engine, intake, radiator, exhaust. Frame, pegs, pedals, stand, and the box behind the covers | 65,000 |
| Cycle | `30-wheels`, `32-fork`, `34-arm` | Wheels, discs, calipers. Fork, bars, levers, mirrors, cables. Arm, shocks, chain | 70,000 |

Nearly everything that went wrong between them was a place where two thirds meet. Settle these before anybody starts:

| Place | Who holds it |
| --- | --- |
| Clamps of the fork | Cycle. Behind the legs they end 3 cm after them, or they get into the tank when they turn |
| Lamp and clocks | Body, from ears around the fork tubes and from the upper clamp |
| Front mudguard | Body, between the legs. Its braces end inside of the sliders, which are of the cycle |
| Under the tank | Engine: nothing higher than its floor, except the backbone |
| Seat and rear mudguard | Body, on the rails of the frame, which are of the engine |
| Behind the side covers | Engine: a black box, so that nobody looks through |
| Shocks | The engine welds their upper bolt to the frame. Cap, spring and rod stay still, `shock_…`, and the lower body goes with the arm, `arm_shock_…` |
| Pivot of the arm | Engine: bearings and plates. Cycle: the cross tube between them |
| Chain | Engine: the small sprocket and its cover. Cycle: the chain and the large one |
| Mufflers | Engine, outside of the axle and its nuts |
| Cables and hoses | Cycle, slack, from the levers to the steering head, and they end inside of it. The engine starts others there |
| Brake hoses | Cycle. One that crosses the fork is two pieces that slide in each other |

## Moving parts

The name of a part says what moves it. A star in `90-joints.pipe` is every part whose name starts or ends like that:

```pipe
group("steering", ["steer_*"], pivot=spot(0,OFFSET,CLAMP_TOP))
group("steering/fork", ["fork_*"], pivot=(0,FRONT,FRONT_R))
group("steering/fork/wheel_f", ["*_f"], pivot=(0,FRONT,FRONT_R))
group("arm", ["arm_*"], pivot=PIVOT)
group("arm/wheel_r", ["*_r"], pivot=(0,REAR,REAR_R))
```

And in `vehicle.json` the axis of each one, in the axes of the parts:

```json
"moves": {
  "steering": { "turn": [0, 0.4226, 0.9063], "most": 32 },
  "fork": { "slide": [0, 0.4226, 0.9063], "most": 0.05 },
  "wheel_f": { "turn": [1, 0, 0], "most": 360 },
  "arm": { "turn": [1, 0, 0], "most": 4 },
  "wheel_r": { "turn": [1, 0, 0], "most": 360 }
}
```

`measure.ts` moves each one to its end, also the fork while it steers, and says what gets into what. The shocks and the chain join two things that move: let the lower body slide over the rod, and let the chain turn with the arm.

## Rider

- **Hands, feet and seat decide the posture.** Fix those five points first and solve elbows and knees with two bones. Elbows go out and a bit down, and knees against the tank.
- The chest over the tank in a sport one, with the eyes just above the screen. Shoulders in front of the hips by 0.35 to 0.45 m. In a naked one the back is almost upright, 15° to 25° ahead.
- When the seat, the bars or the pegs move, everything else of the rider has to be solved again. Check that the helmet does not touch the screen and the knees do not enter the fairing.
- The rider leans into the corner before the motorcycle does, and the inner knee opens. For that use a skeleton in the game, or a few joints: hips, chest, head.
- Close the neck of the suit under the helmet. The chase camera looks down into it.
- Head, helmet and gloves get the triangles. Legs and trunk are simple solids.

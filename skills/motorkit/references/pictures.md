# Pictures of the reference

## License first

| What the page says | What you may do |
| --- | --- |
| A license that allows reuse, and a download | Look at it, measure it. Using its mesh is a different job, with its credit |
| No license and no download | Look at it like at any photo. Never take the mesh out of the viewer |
| A "NoAI" tag, or terms that forbid it | Do not open it with an AI, thumbnails included. Look for photos of the real vehicle |
| Photos of the real vehicle | Look at them. They belong to their author, so they never go in the repository |

The shape of a real vehicle and its badges can be protected even when every triangle is yours. Leave out logos, names and plates, give it a name of its own, and tell the user in one sentence that a closer likeness brings a higher risk. The decision is theirs.

## The views

Take **side, front, rear, top, front34 and rear34**, and also **right** for a motorcycle, whose two sides are different. Save them with those names, all of the same size. Use the longest lens there is: a narrow field of view hides the perspective and lets you read sizes. Then take details as large as possible: a headlamp, a tail lamp, a wheel, the mirror, the intake, the seat or the cabin, and the texture of the tires.

With a 3D viewer, hide its interface and turn the vehicle without changing the distance, and fit its cameras by hand. Ordinary photos were taken from anywhere, so find their cameras instead.

## Photos of a real one

Four to six photos of the same model and year, taken without moving it: both sides of its nose, a side, the tail and one from above. They may be close, tilted or cropped. What they show is measured in millimeters once their cameras are known, and no eye is as good.

1. Save them in one folder as `side.jpg`, `front34.jpg` and so on, with a `photos.json`:

```json
{
  "photos": {
    "side": { "size": [1280, 960], "from": [-3.4, -0.5, 0.9] },
    "front34": { "size": [1280, 1333], "from": [1.4, -2.3, 1.5], "isCropped": true },
    "rear": { "size": [1280, 1707], "from": [-0.4, 2.4, 1], "lens": 70 }
  },
  "points": {
    "front axle": { "at": [0.1, -0.69, 0.3], "isKnown": true, "seen": { "side right": [1009, 661] } },
    "lamp tip": { "at": [0.05, -0.8, 0.8], "seen": { "front34": [470, 568], "front34 right": [381, 537], "side right": [1079, 396] } },
    "tail tip": { "at": [0, 0.9, 1], "seen": { "side": [158, 261], "rear": [418, 328] } }
  }
}
```

2. **Mark 15 to 30 points**, each one in two photos or more: tips and corners of the lamps, the tail, the screen or the roof, mirrors, indicators, ends of the bars, handles, lower corners. A tip or a corner is a good mark, and a curve is not. Read its pixel in `--zoom 'side:900,500,300,200'`, which writes the pixels over the photo.
3. **Places are on the left side**, and `"side right"` is the same thing on the other one. Both sides in one photo are worth two photos. With x = 0 it stays in the middle.
4. **Known points give the scale**: both axles, and the top, the front and the foot of the tires in the side photo, with the sizes of your physics. `from` is half a meter off or less, and the other guesses 5 cm.
5. `bun SK/photos.ts pictures/photos.json` finds everything. `LOOK AGAIN` is a mark on the wrong thing, or wheels that are turned. A place with ±250 is in one photo only: mark it in another one.
6. Put `cameras.json` in the `cameras` of `vehicle.json`. The studio then draws yours from the same spot and with the same lens, over the same pixels.

After that, read each line of the vehicle in meters: `--meet` when two photos see it, and `--on 'side right:870,190|x=0.17'` when one does and you know its width. Take the width from the front or from above, and the length and height from the side. These are the numbers of the curves and the rows of points, in the axes of the parts.

## Fit the cameras of a viewer

`--grid` draws on top of the reference the axes of the vehicle in meters, a green circle for each tire and a pink box for the limits of physics.

1. Side view: move the distance until both circles fall on both tires. If the near ones fit and the far ones do not, change the field of view.
2. Front and rear: the same with the track. Top: with the four tires.
3. Three quarters: start from the side camera turned 40° and adjust the height until the far wheel fits too.

When the wheelbase of the reference is not the one of your physics, fit the front axle first and read the length between axles as a proportion. Keep the overhangs in proportion to the tire and not to the whole length: that is what the eye compares.

## What makes it recognizable

Write down the differences in this order, because this is the order in which a player sees them:

1. **Stance.** Gap between tire and arch, how far the tire sits from the side, height of the body over the ground, rake.
2. **Silhouette from the side.** Where the windshield starts, the highest point of the roof, the height of the tail against the nose. For a motorcycle the line from the nose over the tank to the seat and the tail.
3. **The face.** Outline of the lamps, what is between them, how many intakes and how deep.
4. **The glass.** Its outline is as recognizable as the lamps: the angle of the rear corner, the thickness of the pillars.
5. **Wheels.** Number of spokes, whether they come in pairs, how deep the center is.
6. **The tail.** Lamps, plate, exhaust, wing.
7. **Lines.** A crease along the doors, a flare that starts in an edge, a panel that overlaps another.

Square or round is the most common mistake. Look at how wide the highlight is where two faces meet: that width is the radius, and it says how far apart the two points of that edge go.

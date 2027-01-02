# In the game

## Three.js

Copy `game/loadVehicle.ts` to the project: it only needs Three.js 0.188 or later. Put the files of `build/` where the game serves its assets.

```ts
import { castShadowFrom, loadVehicle } from "./loadVehicle.ts";

const [car, shadow] = await Promise.all([loadVehicle("/vehicles/coupe/high.glb"), loadVehicle("/vehicles/coupe/far.glb")]);
castShadowFrom(shadow, car);
car.materials.get("body_paint")?.color.set("#b3202a");
scene.add(car.model);

// In every frame. Degrees, and meters for what slides, from its rest.
for (const side of ["steer_fl", "steer_fr"]) car.move(side, steer);
for (const wheel of ["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"]) car.move(wheel, rolled);
car.materials.get("brake_light")?.setValues({ emissiveIntensity: isBraking ? 1.5 : 0 });

// When it leaves.
scene.remove(car.model);
for (const vehicle of [car, shadow]) vehicle.dispose();
```

- The file is **Y up, with the nose toward +Z, the left side at +X and its origin on the ground** between the axles. Put it inside of the group that physics moves, and lower it by the height of the center of mass.
- **Signs.** Each joint turns around the axis that `vehicle.json` gives it, with the right hand: thumb along the axis. With `[0, 0, 1]` a positive angle steers to the left, and with `[1, 0, 0]` a positive one rolls ahead. Check it once with `--move`.
- **Load it in a screen of waiting and never in a race.** Compile its materials with `renderer.compileAsync` before the first frame that shows it.
- **The one that casts the shadow is never seen.** To show `far` from a distance load it again.
- **Levels.** Choose by the device first and then by distance: `low` or `medium` for the one of the player on a phone, and `far` for the others from 30 m. Change with some margin, 30 m to go and 27 m to come back, so that it does not blink.
- **Many at once.** Load each level one time and clone its `model`. Geometries and materials are shared, so a color of its own needs a copy of the paint, and only the last one calls `dispose`.
- The near version and `far` must show the same color and the same lamps. Look at both at the distance of the change.
- Measure frames per second on the slowest phone that counts, in the busiest place of the game. Triangles are only a hint.

## Serve it

Compress `.glb` with Brotli or gzip on the server or in the build: they have no compression inside, and lose three quarters of their size. Give them a name with a hash or a version, because browsers keep them.

## Other engines

The files are glTF 2.0 with `KHR_mesh_quantization`. Blender opens them with names, joints, colors and axes in place. The importer of Unreal 5.9 lists the extensions that they use, but this skill has not been tried there. In any other engine check four things: the axes, one joint, the darkening in the vertex colors, and the emission of the lamps.

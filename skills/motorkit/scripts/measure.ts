/**
 * Checks the parts of a vehicle and what `build.ts` wrote, and says where each problem is.
 *
 *   bun measure.ts <vehicle/> [--built build/] [--ground 0.1] [--holes 20] [--leaks 100]
 *   bun measure.ts <vehicle/> --parts 20-engine,30-cycle     # only these files, while you write them
 *   bun measure.ts <vehicle/> --count                        # how many triangles each part has
 *   bun measure.ts <vehicle/> --at 0.5,-1.9,0.55             # the parts that are near a place
 *   bun measure.ts <vehicle/> --pixel 'front34:512,300|…'    # the parts under a pixel of the studio
 *     [--look …] [--size 1100x688]
 *
 * It ends with 1 when something has to be looked at. Places are in the axes of the parts.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { brotliCompressSync } from "node:zlib";
import { boxOf, compareOutlines, findHits, findHoles, findTwins, placesOf } from "./checks.ts";
import type { Flaw, Solid } from "./checks.ts";
import { listMotions } from "./joints.ts";
import { findLoose } from "./loose.ts";
import { toFile, toParts } from "./looks.ts";
import type { Way } from "./looks.ts";
import { io, listPieces } from "./pack.ts";
import type { Piece } from "./pack.ts";
import { explain, readLooks, readVehicle, shape } from "./vehicle.ts";
import type { Camera } from "./vehicle.ts";
import { along, findNear, findUnder } from "./where.ts";

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: {
    built: { type: "string", default: "build" },
    ground: { type: "string", default: "0.1" },
    holes: { type: "string", default: "20" },
    leaks: { type: "string", default: "100" },
    parts: { type: "string", default: "" },
    count: { type: "boolean", default: false },
    at: { type: "string" },
    reach: { type: "string", default: "0.03" },
    pixel: { type: "string" },
    look: { type: "string", default: "" },
    size: { type: "string", default: "1100x688" },
    help: { type: "boolean", default: false },
  },
});
const [path] = positionals;
if (path === undefined || values.help) explain(import.meta.path);
const vehicle = readVehicle(path);
const only = values.parts.split(",").filter((name) => name !== "");
const { glb, report } = await shape(vehicle, only);
const pieces = listPieces(await io.readBinary(glb));
const say = (place: readonly number[], digits = 2) => toParts(place).map((value) => value.toFixed(digits)).join(",");
const countOf = ({ faces }: Piece) => faces.corners.length / 3;
const asSolid = ({ name, face, faces, joints }: Piece): Solid => ({ name, material: face.getMaterial(), faces, joint: joints[0] });

let problems = 0;
const tell = (isFine: boolean, text: string) => {
  if (!isFine) problems++;
  console.log(`${isFine ? "  ok  " : " LOOK "} ${text}`);
};
const add = (text: string) => console.log(`         ${text}`);
/** Each one comes with the camera that sees it. */
const list = (flaws: readonly (Flaw & { names?: string })[], isNeeded: boolean) => {
  if (!isNeeded) return;
  for (const { area, at, from, names } of flaws.slice(0, 6)) {
    add(`${Math.round(area)} cm²${names === undefined ? "" : ` of ${names}`}: --look 'there:${say(along(at, from, 3))}:${say(at)}:9'`);
  }
};

const { min, max, wheels, lean } = vehicle.limits;
/** In the axes of the parts, where a box goes over the limits of the physics. */
function findOutside(box: ReturnType<typeof boxOf>): string[] {
  const [one, two] = [toParts(box.low), toParts(box.high)];
  return [0, 1, 2].flatMap((axis) => {
    const ends = [one[axis] ?? 0, two[axis] ?? 0].toSorted((a, b) => a - b);
    const [low = 0, high = 0] = ends;
    return [
      ...(low < (min[axis] ?? 0) - 0.002 ? [`${"xyz"[axis]} ${low.toFixed(3)}`] : []),
      ...(high > (max[axis] ?? 0) + 0.002 ? [`${"xyz"[axis]} ${high.toFixed(3)}`] : []),
    ];
  });
}

/** The tire is the largest thing that turns with each wheel. */
const tires = Object.entries(vehicle.moves).flatMap(([name, { most }]) => {
  const turning = most < 360 ? [] : pieces.filter(({ joints }) => joints.some((joint) => joint.getName() === name));
  const boxes = turning.map((piece) => ({ tire: piece.name, ...boxOf(placesOf(piece.faces)) }));
  const [largest] = boxes.toSorted((a, b) => b.high[1] - b.low[1] - (a.high[1] - a.low[1]));
  if (largest === undefined) return [];
  const { tire, low, high } = largest;
  const middle = toParts([0, 1, 2].map((axis) => ((low[axis] ?? 0) + (high[axis] ?? 0)) / 2));
  return [{ name, tire, middle, radius: (high[1] - low[1]) / 2 }];
});

/** The physics and the model have to agree on the wheels. */
function checkWheels(): void {
  const wrong = wheels.flatMap(({ center, radius }) => {
    const far = ({ middle }: (typeof tires)[number]) => Math.hypot(...center.map((value, axis) => value - (middle[axis] ?? 0)));
    const [near] = tires.toSorted((a, b) => far(a) - far(b));
    if (near !== undefined && far(near) < 0.004 && Math.abs(near.radius - radius) < 0.004) return [];
    const now = near === undefined ? "nothing turns there" : `${near.name} is at ${near.middle.map((value) => value.toFixed(3)).join(",")} with ${near.radius.toFixed(3)}`;
    return [`it has one at ${center.join(",")} with a radius of ${radius}, and ${now}`];
  });
  tell(wrong.length === 0, `${wheels.length - wrong.length} of ${wheels.length} wheels are where the physics has them`);
  for (const text of wrong) add(text);
}

function checkParts(): void {
  console.log("parts");
  const open = Object.entries(report.parts ?? {}).filter(([, { watertight }]) => !watertight);
  tell(open.length === 0, `${pieces.length} parts, ${open.length} open`);
  for (const [name, { open_at }] of open) add(`${name}${open_at === undefined ? "" : ` near ${open_at.join(",")}`}`);
  for (const text of report.warnings ?? []) tell(false, text);
  const outside = pieces.map(({ name, faces }) => ({ name, over: findOutside(boxOf(placesOf(faces))) })).filter(({ over }) => over.length > 0);
  tell(outside.length === 0, `${outside.length} parts go over the limits`);
  for (const { name, over } of outside) add(`${name} at ${over.join(" and ")}`);
  if (only.length === 0) checkWheels();
  const solids = pieces.map(asSolid);
  const twins = findTwins(solids).filter(({ area }) => area >= 3);
  tell(twins.length === 0, `${twins.length} pairs of parts share a surface`);
  list(twins, true);

  // A lamp may float in its housing. Without the other files nobody knows what holds the rest.
  const lamps = pieces.filter(({ face }) => face.getMaterial()?.getEmissiveFactor().some((value) => value > 0)).map(({ name }) => name);
  const loose = findLoose(solids).filter(({ names }) => names.some((name) => !lamps.includes(name)));
  const sizeOf = (size: Way) => toParts(size).map((value) => Math.abs(value).toFixed(2)).join(" × ");
  tell(loose.length === 0 || only.length > 0, `${loose.length} pieces hang in the air`);
  for (const { names, at, size } of loose.slice(0, 12)) add(`${names.join(" + ")} near ${say(at, 3)}, ${sizeOf(size)} m`);
  // The joints are in a file of their own, which joins all the others.
  if (only.length > 0) return;
  const stuck = new Set<string>();
  for (const { title, moving, still, poses } of listMotions(pieces, vehicle.moves)) {
    if (moving.length === 0) {
      tell(false, `no joint is called ${title}`);
      continue;
    }
    const { hits, held } = findHits(moving.map(asSolid), still.map(asSolid), poses);
    tell(hits.length === 0, `${title} and hits ${hits.length} parts`);
    for (const { names, pose, at } of hits.slice(0, 6)) add(`${names} with ${pose}, near ${say(at, 3)}`);
    if (held.length > 0) add(`in each other at rest: ${held.join(", ")}`);
    for (const text of held) if (tires.some(({ tire }) => text.startsWith(`${tire} in `))) stuck.add(text);
  }
  tell(stuck.size === 0, `${stuck.size} tires are inside of something`);
  for (const text of stuck) add(text);
  if (wheels.every(({ center }) => center[0] === 0)) checkLean();
}

/** How far a motorcycle leans before something else than its tires is on the ground. */
function checkLean(): void {
  const all = pieces.map(({ name, faces }) => ({ name, places: placesOf(faces) }));
  const ground = Math.min(...wheels.map(({ center, radius }) => center[2] - radius));
  const isTire = ({ places }: (typeof all)[number]) => places.some(([, up]) => up < ground + 0.005);
  const [tires, others] = [all.filter(isTire), all.filter((item) => !isTire(item))];
  for (const [side, name] of [[1, "left"], [-1, "right"]] as const) {
    const touched = Array.from({ length: 50 }, (_, at) => at + 15).flatMap((degrees) => {
      const [sine, cosine] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
      const lowest = (places: readonly Way[], line: (z: number) => number) =>
        places.reduce<readonly [number, number]>((low, [x, y, z]) => {
          const over = y * cosine - side * x * sine - line(z);
          return over < low[0] ? [over, z] : low;
        }, [Infinity, 0]);
      // The ground goes through the lowest place of both tires.
      const [[one, here] = [0, 0], [two, there] = [0, 1]] = tires.map(({ places }) => lowest(places, () => 0));
      const line = (z: number) => one + ((two - one) * (z - here)) / (there - here || 1);
      const first = others.find(({ places }) => lowest(places, line)[0] < 0);
      return first === undefined ? [] : [{ degrees, first: first.name }];
    });
    const [first] = touched;
    const text = first === undefined ? "leans 64 degrees" : `leans ${first.degrees} degrees until ${first.first} touches the ground`;
    tell((first?.degrees ?? 90) >= (lean ?? 0), `to the ${name} it ${text}${lean === undefined ? "" : `, and the game needs ${lean}`}`);
  }
}

async function checkLevel(name: string, budget: number, near: readonly Piece[] | undefined): Promise<Piece[]> {
  console.log(`\n${name}`);
  const file = new Uint8Array(readFileSync(join(values.built, `${name}.glb`)));
  const built = listPieces(await io.readBinary(file));
  const faces = built.map((piece) => piece.faces);
  const triangles = built.reduce((sum, piece) => sum + countOf(piece), 0);
  const weight = Math.round(brotliCompressSync(file).length / 1000);
  tell(triangles <= budget, `${triangles} triangles of ${budget}, in ${built.length} draws and ${weight} KB compressed`);

  const box = boxOf(faces.flatMap(placesOf));
  const outside = findOutside(box);
  const size = toParts([0, 1, 2].map((axis) => (box.high[axis] ?? 0) - (box.low[axis] ?? 0))).map((value) => Math.abs(value).toFixed(2));
  tell(outside.length === 0, `${size.join(" × ")} m${outside.length === 0 ? "" : `, over the limits at ${outside.join(" and ")}`}`);

  if (name !== "far") {
    const body = built.filter(({ joints }) => joints.length === 0);
    const ground = Math.min(...wheels.map(({ center, radius }) => center[2] - radius));
    const room = boxOf(body.flatMap((piece) => placesOf(piece.faces))).low[1] - ground;
    tell(room >= Number(values.ground), `${room.toFixed(3)} m from the ground to the body`);
  }
  const holes = findHoles(faces);
  const worst = holes[0]?.area ?? 0;
  // From far away nobody can see into one that is three times as large.
  const most = Number(values.holes) * (name === "far" ? 3 : 1);
  tell(worst <= most, `${Math.round(worst)} cm² is the largest hole, where the back of a face is in sight`);
  list(holes, worst > most);
  if (near !== undefined) {
    const { gap, light, leaks } = compareOutlines(near.map((piece) => piece.faces), faces);
    const allowed = name === "far" ? 0.03 : 0.01;
    tell(gap <= allowed, `its outline is ${(gap * 1000).toFixed(0)} mm away from the best one`);
    tell(light <= Number(values.leaks), `${Math.round(light)} cm² of its shadow let light through`);
    list(leaks, light > Number(values.leaks));
  }
  return built;
}

if (values.count) {
  const names = Map.groupBy(pieces, ({ name }) => name.replace(/_\d+$/, ""));
  const rows = [...names].map(([name, all]) => ({ name, all, sum: all.reduce((sum, piece) => sum + countOf(piece), 0) }));
  const show = (sum: number, text: string) => console.log(`${String(sum).padStart(7)}  ${text}`);
  for (const { name, all, sum } of rows.sort((a, b) => b.sum - a.sum)) {
    const times = all.length > 1 ? ` in ${all.length}` : "";
    show(sum, `${name}${times}, ${all[0]?.face.getMaterial()?.getName() ?? "no material"}`);
  }
  show(rows.reduce((total, { sum }) => total + sum, 0), "in all");
} else if (values.at !== undefined) {
  const found = findNear(pieces, toFile(values.at.split(",").map(Number)), Number(values.reach));
  for (const { name, far } of found) console.log(`${(far * 1000).toFixed(1).padStart(6)} mm  ${name}`);
  if (found.length === 0) console.log(`Nothing within ${values.reach} m`);
} else if (values.pixel !== undefined) {
  const cameras: Readonly<Record<string, Camera>> = { ...vehicle.cameras, ...readLooks(values.look) };
  const [width = 1100, height = 688] = values.size.split("x").map(Number);
  for (const item of values.pixel.split("|")) {
    const [view = "", spot = ""] = item.split(":");
    const [x = 0, y = 0] = spot.split(",").map(Number);
    const camera = cameras[view];
    if (camera === undefined) throw new Error(`No camera is called ${view}: ${Object.keys(cameras).join(", ")}`);
    const found = findUnder(pieces, camera, x, y, [width, height]).slice(0, 4);
    console.log(`${item}  ${found.map(({ name, at }) => `${name} at ${say(at, 3)}`).join(", then ") || "nothing"}`);
  }
} else {
  checkParts();
  let near: Piece[] | undefined;
  const levels = only.length > 0 ? [] : Object.entries(vehicle.levels);
  const files = ["vehicle.json", ...readdirSync(join(vehicle.folder, "parts")).map((file) => `parts/${file}`)];
  const times = files.map((file) => ({ file, time: statSync(join(vehicle.folder, file)).mtimeMs }));
  const [last] = times.toSorted((a, b) => b.time - a.time);
  const [missing, old]: [string[], string[]] = [[], []];
  for (const [name, budget] of levels) {
    const file = join(values.built, `${name}.glb`);
    if (!existsSync(file)) {
      missing.push(name);
      continue;
    }
    if (last !== undefined && statSync(file).mtimeMs < last.time) old.push(name);
    const built = await checkLevel(name, budget, near);
    near ??= built;
  }
  const again = `bun build.ts ${path} --out ${values.built}`;
  if (missing.length + old.length > 0) console.log("");
  if (missing.length > 0) tell(false, `no ${missing.join(", ")} in ${values.built}: ${again}`);
  if (old.length > 0) tell(false, `${old.join(", ")} are older than ${last?.file}: ${again}`);
  console.log(problems === 0 ? "\nAll fine." : `\n${problems} to look at.`);
  process.exitCode = problems === 0 ? 0 : 1;
}

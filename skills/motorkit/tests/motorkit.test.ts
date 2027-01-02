import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boxOf, compareOutlines, findHits, findHoles, findTwins, placesOf } from "../scripts/checks.ts";
import type { Pose, Solid } from "../scripts/checks.ts";
import { findLoose } from "../scripts/loose.ts";
import type { Faces, Way } from "../scripts/looks.ts";
import { finish, io, listPieces } from "../scripts/pack.ts";
import { readLooks, readVehicle, shape } from "../scripts/vehicle.ts";

// Whole vehicles take a second here and several on a small machine: the limit is for what never ends.
setDefaultTimeout(30_000);

/** A box that looks outside, without the sides that are named: `+x` is the one at the end of x. */
function createBox(low: Way, high: Way, without: readonly string[] = [], isGlass = false): Faces {
  const [places, normals, corners]: [number[], number[], number[]] = [[], [], []];
  for (const axis of [0, 1, 2]) {
    for (const [end, sign] of [[low, "-"], [high, "+"]] as const) {
      if (without.includes(`${sign}${"xyz"[axis]}`)) continue;
      const [b, c] = [(axis + 1) % 3, (axis + 2) % 3];
      const first = places.length / 3;
      for (const [u, v] of [[low, low], [high, low], [high, high], [low, high]] as const) {
        const spot = [0, 0, 0];
        [spot[axis], spot[b], spot[c]] = [end[axis] ?? 0, u[b] ?? 0, v[c] ?? 0];
        places.push(...spot);
        normals.push(...[0, 1, 2].map((way) => (way === axis ? (sign === "+" ? 1 : -1) : 0)));
      }
      const turn = sign === "+" ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      corners.push(...turn.map((corner) => first + corner));
    }
  }
  return { places: new Float32Array(places), normals: new Float32Array(normals), corners: new Uint32Array(corners), isGlass };
}
const solid = (name: string, faces: Faces): Solid => ({ name, material: name, faces });

describe("checks", () => {
  test("an open box shows its backs, and a glass does not close it", () => {
    const [low, high] = [[0, 0, 0], [0.3, 0.3, 0.3]] as const;
    expect(findHoles([createBox(low, high)])).toEqual([]);
    const open = createBox(low, high, ["+x"]);
    const pane = createBox([0.29, 0, 0], [0.3, 0.3, 0.3], [], true);
    for (const all of [[open], [open, pane]]) expect(findHoles(all)[0]?.area).toBeGreaterThan(150);
  });

  test("two materials on the same plane are twins until one of them goes up", () => {
    const table = solid("table", createBox([0, 0, 0], [0.4, 0.2, 0.4]));
    const plate = (up: number) => solid("plate", createBox([0.1, 0.1, 0.1], [0.3, up, 0.3]));
    const [twin] = findTwins([table, plate(0.2)]);
    expect(twin?.names).toBe("plate and table");
    expect(twin?.area).toBeGreaterThan(300);
    const pane = solid("pane", createBox([0, 0.3, 0], [0.4, 0.31, 0.4], [], true));
    expect(findTwins([table, plate(0.2), pane])).toHaveLength(1);
    expect(findTwins([table, plate(0.205)])).toEqual([]);
  });

  test("a joint hits what is on its way, and what it already held comes apart", () => {
    const arm = solid("arm", createBox([0, 0, -0.02], [0.5, 0.04, 0.02]));
    const turn = ([x, y, z]: Way, amount: number): Way => {
      const [sine, cosine] = [Math.sin((amount * Math.PI) / 180), Math.cos((amount * Math.PI) / 180)];
      return [x * cosine + z * sine, y, z * cosine - x * sine];
    };
    const pose = (most: number): Pose => ({ name: `${most}`, go: (place) => turn(place, most), back: (place) => turn(place, -most) });
    const post = solid("post", createBox([0.32, -0.1, -0.28], [0.38, 0.1, -0.22]));
    const shaft = solid("shaft", createBox([-0.03, -0.1, -0.03], [0.03, 0.1, 0.03]));
    const { hits, held } = findHits([arm], [post, shaft], [40, -40, 20, -20].map(pose));
    expect(hits.map(({ names }) => names)).toEqual(["arm gets into post"]);
    expect(held).toEqual(["arm in shaft"]);
    expect(findHits([arm], [post, shaft], [20, -20].map(pose)).hits).toEqual([]);
  });

  test("what touches nothing hangs in the air, also when it is a piece of a part", () => {
    const body = solid("body", createBox([0, 0, 0], [1, 0.5, 0.5]));
    const bolt = (up: number) => solid("bolt", createBox([0.4, up, 0.2], [0.42, up + 0.02, 0.22]));
    expect(findLoose([body, bolt(0.5), bolt(0.49)])).toEqual([]);
    const [near, far] = [bolt(0.495).faces, bolt(0.53).faces];
    const bolts = solid("bolts", {
      ...near,
      places: Float32Array.from([...near.places, ...far.places]),
      corners: Uint32Array.from([...near.corners, ...far.corners.map((corner) => corner + near.places.length / 3)]),
    });
    const loose = findLoose([body, bolts]);
    expect(loose.map(({ names }) => names)).toEqual([["bolts"]]);
    expect(loose[0]?.at[1]).toBeCloseTo(0.54);
  });

  test("a slit that the right version does not have lets light through", () => {
    const right = [createBox([0, 0, 0], [0.6, 0.6, 0.1])];
    const slit = [createBox([0, 0, 0], [0.28, 0.6, 0.1]), createBox([0.32, 0, 0], [0.6, 0.6, 0.1])];
    expect(compareOutlines(right, right)).toEqual({ gap: 0, light: 0, leaks: [] });
    expect(compareOutlines(right, slit).light).toBeGreaterThan(100);
  });
});

const folders: string[] = [];
afterAll(() => folders.forEach((folder) => rmSync(folder, { recursive: true })));
function write(parts: Readonly<Record<string, string>>, more: Readonly<Record<string, unknown>> = {}) {
  const folder = mkdtempSync(join(tmpdir(), "motorkit-test-"));
  folders.push(folder);
  mkdirSync(join(folder, "parts"));
  const limits = { min: [-1, -1, 0], max: [1, 1, 1], wheels: [] };
  writeFileSync(join(folder, "vehicle.json"), JSON.stringify({ levels: {}, limits, cameras: {}, ...more }));
  for (const [name, text] of Object.entries(parts)) writeFileSync(join(folder, "parts", `${name}.pipe`), text);
  return readVehicle(folder);
}

describe("vehicles", () => {
  test("a mistake is found by its file and its line", async () => {
    const vehicle = write({ "00-layout": "SIZE = 1\n# nothing\n", "10-body": "body = box(SIZE,1,1)\nroof = box(SIZES,1,1)\n" });
    await expect(shape(vehicle)).rejects.toThrow("10-body.pipe:2");
    // When a function of the kit fails, what counts is the part that called it.
    const body = 'body = box(1,1,1)\n# A note (with an open end\nroof = add(body, text3d("(", 1, 0.1),\n  plate([(0,0),(1,1),(1,0),(0,1)]))\ntail = plate([(0,0),(1,0),(1,1)])\n';
    const kit = "def plate(p) = extrude2d(p, 0, 1)\n";
    await expect(shape(write({ "00-kit": kit, "10-body": body }))).rejects.toThrow("in roof, 10-body.pipe:3");
    // A name that nobody wrote goes into the kit as a word, and fails there.
    await expect(shape(write({ "00-kit": kit, "10-body": "body = plate(DUCT)\n" }))).rejects.toThrow("10-body.pipe:1 needs DUCT");
    const looks = readLooks("lamp:2.6,-5,0.9:0.6,-1.9,0.6:8");
    expect(looks).toEqual({ lamp: [[2.6, -5, 0.9], [0.6, -1.9, 0.6], 8] });
    expect(() => readLooks("lamp:2.6,-5:0.6,-1.9,0.6")).toThrow("lamp:2.6,-5");
  });

  test("a name that is written twice is told, and a star in a group names every part that starts like that", async () => {
    const wheel = (name: string, x: number) => `${name} = cylinder(0.1, 0.05, at=(${x},0,0.1))`;
    const vehicle = write({
      "10-body": `def post(x) = box(x, x, 1)\nbody = post(0.2)\n${wheel("wheel_f", -0.5)}`,
      "20-rear": `def post(x) = box(x, x, 2)\n_step = 1\n${wheel("wheel_r", 0.5)}`,
      "90-joints": 'group("wheels", ["wheel_*"], pivot=(0,0,0.1))',
    });
    const { glb, report } = await shape(vehicle);
    expect(report.warnings).toEqual(["def post is in 10-body.pipe:1 and 20-rear.pipe:1, and only one of them counts"]);
    const held = listPieces(await io.readBinary(glb)).filter(({ joints: [joint] }) => joint?.getName() === "wheels");
    expect(held.map(({ name }) => name).toSorted()).toEqual(["wheel_f", "wheel_r"]);
  });

  test("each level fits in its budget, keeps its joints and has nothing that nobody sees", async () => {
    const levels = { high: 2500, low: 700, far: 150 };
    const body = `body = sphere(0.4, segs=64, at=(0,0,0.5)) | mat("body_paint", color=(0.1,0.3,0.6), clearcoat=1)
hidden = box(0.2, 0.2, 0.2, at=(0,0,0.5)) | mat("plastic_black", color=(0.1,0.1,0.1))
lamp = sphere(0.05, segs=24, at=(0,-0.42,0.5)) | mat("brake_light", color=(0.5,0,0), emissive=(1,0,0), emission=2)
lens = sphere(0.08, segs=24, at=(0,-0.42,0.5)) | mat("lens_red", color=(0.6,0,0), alpha=0.6)
tire = torus(0.2, 0.06, segs=48, rings=16) | rot(0,90,0) | move(0.6,0,0.26) | mat("rubber", color=(0.05,0.05,0.05))
window = sphere(0.1, segs=32, at=(0,0,0.9)) | mat("window_glass", color=(0.1,0.1,0.1), alpha=0.5)
group("wheel", ["tire"], pivot=(0.6,0,0.26))`;
    const vehicle = write({ "10-body": body }, { levels });
    const files = await finish((await shape(vehicle)).glb, vehicle);
    expect([...files.keys()]).toEqual(Object.keys(levels));
    for (const [name, { file }] of files) {
      const pieces = listPieces(await io.readBinary(file));
      const sum = pieces.reduce((total, { faces }) => total + faces.corners.length / 3, 0);
      expect(sum).toBeLessThanOrEqual(levels[name as keyof typeof levels]);
      expect(sum).toBeGreaterThan(levels[name as keyof typeof levels] * 0.5);
      const names = pieces.map((piece) => `${piece.joints[0]?.getName() ?? "body"} ${piece.face.getMaterial()?.getName()}`);
      const near = ["body body_paint", "body brake_light", "body glass", "wheel trim"];
      expect(names.toSorted()).toEqual(name === "far" ? ["body body_paint", "body brake_light", "body trim"] : near);
    }
  });

  test("the letters that a vehicle keeps are whole when they are near", async () => {
    const body = `ball = sphere(0.4, segs=64, at=(0,0,0.5)) | mat("body_paint", color=(0.1,0.3,0.6), clearcoat=1)
dots = sphere(0.02, segs=24, at=(0,-0.41,0.5)) | mat("ink", color=(0,0,0))`;
    const countDots = async (keep: readonly string[]) => {
      const vehicle = write({ "10-body": body }, { levels: { high: 9000, low: 700 }, keep });
      const files = await finish((await shape(vehicle)).glb, vehicle);
      const pieces = await Promise.all([...files.values()].map(async ({ file }) => listPieces(await io.readBinary(file))));
      return pieces.map((all) => all.filter(({ face }) => face.getMaterial()?.getName() === "trim").reduce((sum, { faces }) => sum + faces.corners.length / 3, 0));
    };
    const [[high = 0, low = 0], [, loose = 0]] = [await countDots(["ink"]), await countDots([])];
    expect(low).toBe(high);
    expect(loose).toBeLessThan(high / 2);
  });

  test("a tire inside of the body and a level that is older than the parts are told", () => {
    const body = (half: number) => `body = box(${half * 2}, 0.8, 0.3, at=(0,0,0.3))
tire = torus(0.2, 0.06, segs=48, rings=16) | rot(0,90,0) | move(0.6,0,0.26)`;
    const parts = { "10-body": body(0.6), "90-joints": 'group("wheel", ["tire"], pivot=(0.6,0,0.26))' };
    const limits = { min: [-1, -1, 0], max: [1, 1, 1], wheels: [{ center: [0.6, 0, 0.26], radius: 0.26 }] };
    const { folder } = write(parts, { levels: { high: 5000 }, limits, moves: { wheel: { turn: [1, 0, 0], most: 360 } } });
    const built = join(folder, "build");
    const run = (script: string, ...args: readonly string[]) =>
      Bun.spawnSync(["bun", join(import.meta.dir, `../scripts/${script}.ts`), folder, ...args]).stdout.toString();
    run("build", "--out", built);
    const first = run("measure", "--built", built);
    expect(first).toContain("LOOK  1 tires are inside of something\n         tire in body");
    expect(first).not.toContain("older");
    const file = join(folder, "parts/10-body.pipe");
    writeFileSync(file, body(0.5));
    const later = Date.now() / 1000 + 60;
    utimesSync(file, later, later);
    const second = run("measure", "--built", built);
    expect(second).toContain("ok   0 tires are inside of something");
    expect(second).toContain("LOOK  high are older than parts/10-body.pipe");
  });

  const examples = join(import.meta.dir, "../examples");
  test("each file of the examples can be looked at alone", async () => {
    const files = readdirSync(examples).flatMap((name) =>
      readdirSync(join(examples, name, "parts")).filter((file) => !/^(00|90)-/.test(file)).map((file) => [name, file] as const),
    );
    const reports = await Promise.all(files.map(([name, file]) => shape(readVehicle(join(examples, name)), [file])));
    expect(reports.flatMap(({ report }) => report.warnings ?? [])).toEqual([]);
  });

  test("a point in any curve of the page shapes the skin of a car", async () => {
    const read = (file: string) => readFileSync(join(examples, "coupe/parts", `${file}.pipe`), "utf8");
    const [kit, skin] = [read("00-kit"), read("00-skin")];
    const findTop = async (page: string) => {
      const { glb } = await shape(write({ "00-kit": kit, "00-layout": page, "00-skin": skin, "10-body": "body = hull()" }));
      const [piece] = listPieces(await io.readBinary(glb));
      return piece === undefined ? 0 : boxOf(placesOf(piece.faces)).high[1];
    };
    const page = read("00-layout");
    const higher = page.replace(/^(TOP = .*\(0\.25,0\.885\),)/m, "$1(0.5,1.4),");
    expect(higher).not.toBe(page);
    expect(await findTop(higher)).toBeGreaterThan((await findTop(page)) + 0.2);
  });

  test("the examples share their ready made pieces, and the cars their skin", () => {
    const read = (file: string) => readdirSync(examples).flatMap((name) => {
      const path = join(examples, name, "parts", file);
      return existsSync(path) ? [readFileSync(path, "utf8")] : [];
    });
    const [kits, skins] = [read("00-kit.pipe"), read("00-skin.pipe")];
    expect([kits.length, new Set(kits).size]).toEqual([3, 1]);
    expect([skins.length, new Set(skins).size]).toEqual([2, 1]);
  });
});

/** What can go wrong in a vehicle, and where. Places are in the axes of the files, in meters. */
import { frameOf, picture, spread } from "./looks.ts";
import type { Faces, Way } from "./looks.ts";

export interface Flaw {
  /** In square centimeters. */
  area: number;
  readonly at: Way;
  /** The direction toward the eye that sees it. */
  from: Way;
}

/** Adds an area to the flaw that is near it, or starts another one. */
function note(flaws: Flaw[], at: Way, area: number, from: Way, reach = 0.12): void {
  const near = flaws.find((flaw) => Math.hypot(...at.map((value, axis) => value - (flaw.at[axis] ?? 0))) < reach);
  if (near === undefined) flaws.push({ area, at, from });
  else near.area += area;
}
const worstFirst = (flaws: Flaw[]) => flaws.sort((a, b) => b.area - a.area);
/** Nobody looks at a vehicle from below. */
const aside = (count: number) => spread(count).filter(([, up]) => up > 0.02);
const asSolid = (faces: Faces): Faces => ({ ...faces, isGlass: false });

/**
 * Where the back of a face is the first thing in sight, also through a glass. A game does not draw
 * backs, so there is a hole in each of those places. Each one counts from its worst side.
 */
export function findHoles(all: readonly Faces[], point = 0.008): Flaw[] {
  const solid = all.filter(({ isGlass }) => !isGlass);
  const frame = frameOf(all);
  const worst: Flaw[] = [];
  for (const way of aside(40)) {
    const [front, back] = [false, true].map((isInside) => picture(solid, way, point, frame, isInside));
    if (front === undefined || back === undefined) continue;
    const { wide } = front;
    // A back that is this close behind its front looks the same.
    const isOpen = (place: number) => (back.depth[place] ?? 0) > (front.depth[place] ?? 0) + 0.008;
    const found: Flaw[] = [];
    for (let place = 0; place < wide * wide; place++) {
      // The outline of a thin sheet is a line of backs that nobody sees.
      const isWide = (isOpen(place - 1) && isOpen(place + 1)) || (isOpen(place - wide) && isOpen(place + wide));
      if (isOpen(place) && isWide) note(found, back.locate(place, back.depth[place] ?? 0), (point * 100) ** 2, way);
    }
    for (const { area, at } of found) {
      const same = worst.find((flaw) => Math.hypot(...at.map((value, axis) => value - (flaw.at[axis] ?? 0))) < 0.12);
      if (same === undefined) worst.push({ area, at, from: way });
      else if (area > same.area) Object.assign(same, { area, from: way });
    }
  }
  return worstFirst(worst);
}

/**
 * How many meters the outline of a version is away from the right one, on average, and how many square
 * centimeters let light through that the right one stops. Both count from their worst side.
 */
export function compareOutlines(right: readonly Faces[], other: readonly Faces[], point = 0.01) {
  const frame = frameOf(right);
  let [gap, light, leaks]: [number, number, Flaw[]] = [0, 0, []];
  for (const way of aside(16)) {
    const [one, two] = [right, other].map((all) => picture(all.map(asSolid), way, point, frame));
    if (one === undefined || two === undefined) continue;
    const { wide, depth } = one;
    const isDark = ({ depth: close }: typeof one, place: number) => (close[place] ?? -Infinity) > -Infinity;
    const around = [-2, -1, 0, 1, 2].flatMap((row) => [-2, -1, 0, 1, 2].map((column) => row * wide + column));
    let [edge, wrong] = [0, 0];
    const found: Flaw[] = [];
    for (let place = 0; place < wide * wide; place++) {
      const dark = isDark(one, place);
      if (dark !== isDark(one, place + 1) || dark !== isDark(one, place + wide)) edge++;
      if (dark === isDark(two, place)) continue;
      wrong++;
      if (dark && around.every((step) => isDark(one, place + step))) {
        note(found, one.locate(place, depth[place] ?? 0), (point * 100) ** 2, way);
      }
    }
    gap = Math.max(gap, (wrong / Math.max(1, edge)) * point);
    const sum = found.reduce((total, { area }) => total + area, 0);
    if (sum > light) [light, leaks] = [sum, found];
  }
  return { gap, light, leaks: worstFirst(leaks) };
}

export interface Solid {
  readonly name: string;
  readonly material: unknown;
  readonly faces: Faces;
  /** The closest joint that moves it. */
  readonly joint?: unknown;
}

/** The way that a face looks. */
function facing({ places, corners }: Faces, face: number): Way {
  const spot = (turn: number, axis: number) => places[(corners[face * 3 + turn] ?? 0) * 3 + axis] ?? 0;
  const [ux = 0, uy = 0, uz = 0] = [0, 1, 2].map((axis) => spot(1, axis) - spot(0, axis));
  const [vx = 0, vy = 0, vz = 0] = [0, 1, 2].map((axis) => spot(2, axis) - spot(0, axis));
  const way: Way = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const size = Math.hypot(...way) || 1;
  return [way[0] / size, way[1] / size, way[2] / size];
}

/** Where two parts of different materials share their surface: they flicker in a game. */
export function findTwins(solids: readonly Solid[], point = 0.01): (Flaw & { readonly names: string })[] {
  const frame = frameOf(solids.map(({ faces }) => faces));
  const pairs = new Map<string, Flaw[]>();
  for (const way of aside(20)) {
    let nearest: Float32Array | undefined;
    // What is under a glass is still in sight.
    let cover = new Float32Array();
    let first: (readonly [solid: Solid, face: number] | undefined)[] = [];
    const maybe: { place: number; close: number; names: string; at: Way }[] = [];
    for (const solid of solids) {
      const { depth, owner, locate } = picture([asSolid(solid.faces)], way, point, frame);
      if (nearest === undefined) {
        nearest = new Float32Array(depth.length).fill(-Infinity);
        cover = nearest.slice();
        first = Array.from({ length: depth.length });
      }
      for (const [place, close] of depth.entries()) {
        if (close === -Infinity) continue;
        if (!solid.faces.isGlass) cover[place] = Math.max(cover[place] ?? 0, close);
        const before = nearest[place] ?? 0;
        const [other, side = 0] = first[place] ?? [];
        const face = owner[place] ?? 0;
        if (Math.abs(close - before) < 0.0003 && other !== undefined && other.material !== solid.material) {
          const [one, two] = [facing(solid.faces, face), facing(other.faces, side)];
          // Two that cross are this close in a thin line too.
          if (one[0] * two[0] + one[1] * two[1] + one[2] * two[2] > 0.985) {
            const names = [solid.name, other.name].toSorted().join(" and ");
            maybe.push({ place, close, names, at: locate(place, close) });
          }
        }
        if (close <= before) continue;
        nearest[place] = close;
        first[place] = [solid, face];
      }
    }
    const found = new Map<string, Flaw[]>();
    for (const { place, close, names, at } of maybe) {
      // Something else is over both.
      if ((cover[place] ?? 0) > close + 0.0003) continue;
      const flaws = found.get(names) ?? [];
      found.set(names, flaws);
      note(flaws, at, (point * 100) ** 2, way, Infinity);
    }
    for (const [names, [flaw]] of found) {
      if (flaw !== undefined && flaw.area > (pairs.get(names)?.[0]?.area ?? 0)) pairs.set(names, [flaw]);
    }
  }
  return [...pairs].flatMap(([names, flaws]) => flaws.map((flaw) => ({ ...flaw, names }))).sort((a, b) => b.area - a.area);
}

/** Tells whether a place is inside of a closed part, by what is over it. */
export function createInside({ places, corners }: Faces): (x: number, y: number, z: number) => boolean {
  const cell = 0.02;
  const cells = new Map<number, number[]>();
  const spot = (corner: number, axis: number) => places[(corners[corner] ?? 0) * 3 + axis] ?? 0;
  const keyOf = (x: number, z: number) => (x + 2048) * 4096 + z + 2048;
  for (let at = 0; at < corners.length; at += 3) {
    const [left = 0, right = 0, back = 0, front = 0] = [0, 2].flatMap((axis) => {
      const all = [spot(at, axis), spot(at + 1, axis), spot(at + 2, axis)];
      return [Math.floor(Math.min(...all) / cell), Math.floor(Math.max(...all) / cell)];
    });
    for (let x = left; x <= right; x++) {
      for (let z = back; z <= front; z++) {
        const list = cells.get(keyOf(x, z));
        if (list === undefined) cells.set(keyOf(x, z), [at]);
        else list.push(at);
      }
    }
  }
  return (px, y, pz) => {
    // Away from the edges of the faces, where a place may count twice.
    const [x, z] = [px + 1.3e-6, pz + 2.3e-6];
    let over = 0;
    for (const at of cells.get(keyOf(Math.floor(x / cell), Math.floor(z / cell))) ?? []) {
      const [ax, az, bx, bz] = [spot(at, 0), spot(at, 2), spot(at + 1, 0), spot(at + 1, 2)];
      const [cx, cz] = [spot(at + 2, 0), spot(at + 2, 2)];
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (area === 0) continue;
      const one = ((bx - x) * (cz - z) - (cx - x) * (bz - z)) / area;
      const two = ((cx - x) * (az - z) - (ax - x) * (cz - z)) / area;
      if (one < 0 || two < 0 || one + two > 1) continue;
      if (one * spot(at, 1) + two * spot(at + 1, 1) + (1 - one - two) * spot(at + 2, 1) > y) over++;
    }
    return over % 2 === 1;
  };
}

/** Places all over the surface of a part, a centimeter apart. */
function walk({ places, corners }: Faces): Way[] {
  const list: Way[] = [];
  for (let at = 0; at < corners.length; at += 3) {
    const [a, b, c] = [0, 1, 2].map((turn): Way => {
      const place = (corners[at + turn] ?? 0) * 3;
      return [places[place] ?? 0, places[place + 1] ?? 0, places[place + 2] ?? 0];
    });
    if (a === undefined || b === undefined || c === undefined) continue;
    const far = (from: Way, to: Way) => Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2]);
    const count = Math.min(200, Math.ceil(Math.max(far(a, b), far(b, c), far(c, a)) / 0.01));
    for (let row = 0; row < count; row++) {
      for (let column = 0; column < count - row; column++) {
        const [u, v] = [(row + 1 / 3) / count, (column + 1 / 3) / count];
        const mix = (axis: 0 | 1 | 2) => a[axis] * (1 - u - v) + b[axis] * u + c[axis] * v;
        list.push([mix(0), mix(1), mix(2)]);
      }
    }
  }
  return list;
}

export interface Box {
  readonly low: Way;
  readonly high: Way;
}
export function boxOf(places: readonly Way[]): Box {
  const ends = ([0, 1, 2] as const).map((axis) =>
    places.reduce<[number, number]>(
      ([low, high], place) => [Math.min(low, place[axis]), Math.max(high, place[axis])],
      [Infinity, -Infinity],
    ),
  );
  const [low, high] = [0, 1].map((side): Way => [ends[0]?.[side] ?? 0, ends[1]?.[side] ?? 0, ends[2]?.[side] ?? 0]);
  return { low: low ?? [0, 0, 0], high: high ?? [0, 0, 0] };
}
export const placesOf = ({ places }: Faces): Way[] =>
  Array.from({ length: places.length / 3 }, (_, at): Way => [places[at * 3] ?? 0, places[at * 3 + 1] ?? 0, places[at * 3 + 2] ?? 0]);
export const isIn = ({ low, high }: Box, [x, y, z]: Way) =>
  x > low[0] && x < high[0] && y > low[1] && y < high[1] && z > low[2] && z < high[2];
export const doMeet = (a: Box, b: Box) =>
  ([0, 1, 2] as const).every((axis) => a.low[axis] < b.high[axis] && b.low[axis] < a.high[axis]);

const studied = new WeakMap<Faces, { places: Way[]; box: Box; inside: ReturnType<typeof createInside> }>();
function study(faces: Faces) {
  const places = studied.get(faces)?.places ?? walk(faces);
  const known = studied.get(faces) ?? { places, box: boxOf(places), inside: createInside(faces) };
  studied.set(faces, known);
  return known;
}

/** Where a pose of the joints takes a place, and the way back. */
export interface Pose {
  readonly name: string;
  readonly go: (place: Way) => Way;
  readonly back: (place: Way) => Way;
}

/**
 * Which parts get into each other when a joint moves. Those that already were when it was still come
 * apart: that is right for a shaft in its bearing and wrong for a tire in its mudguard.
 */
export function findHits(moving: readonly Solid[], still: readonly Solid[], poses: readonly Pose[]) {
  // A touch is not a hit: this deep and no less.
  const deep = 0.003;
  const steps = [[deep, 0, 0], [-deep, 0, 0], [0, deep, 0], [0, -deep, 0], [0, 0, deep], [0, 0, -deep]];
  const findIn = (faces: Faces, places: readonly Way[] = []) => {
    const { box, inside } = study(faces);
    return places.find((place) => {
      const [x, y, z] = place;
      if (!isIn(box, place) || !inside(x, y, z)) return false;
      return steps.every(([dx = 0, dy = 0, dz = 0]) => inside(x + dx, y + dy, z + dz));
    });
  };
  const rest: Pose = { name: "", go: (place) => place, back: (place) => place };
  const all = [rest, ...poses];
  const movers = moving.map(({ name, faces }) => ({
    name,
    faces,
    moved: all.map(({ go }) => study(faces).places.map(go)).map((places) => ({ places, box: boxOf(places) })),
  }));
  // All the room that they take on their way.
  const room = boxOf(movers.flatMap(({ moved }) => moved.flatMap(({ box: { low, high } }) => [low, high])));
  const hits: { names: string; pose: string; at: Way }[] = [];
  const held: string[] = [];
  for (const { name, faces } of still) {
    const { places, box } = study(faces);
    if (!doMeet(box, room)) continue;
    const near = places.filter((place) => isIn(room, place));
    const returned = all.map(({ back }) => near.map(back));
    for (const mover of movers) {
      for (const [index, pose] of all.entries()) {
        const now = mover.moved[index];
        if (now === undefined || !doMeet(now.box, box)) continue;
        const own = findIn(mover.faces, returned[index]);
        const at = findIn(faces, now.places) ?? (own && pose.go(own));
        if (at === undefined) continue;
        if (pose === rest) held.push(`${mover.name} in ${name}`);
        else hits.push({ names: `${mover.name} gets into ${name}`, pose: pose.name, at });
        break;
      }
    }
  }
  return { hits, held };
}

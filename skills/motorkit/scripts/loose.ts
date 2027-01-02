/** Finds what hangs in the air. Places are in the axes of the files, in meters. */
import { boxOf, createInside, doMeet, isIn } from "./checks.ts";
import type { Box, Solid } from "./checks.ts";
import type { Faces, Way } from "./looks.ts";

/** Sets that grow together: two things in the same one reach each other. */
function createSets(count: number) {
  const parent = Array.from({ length: count }, (_, item) => item);
  const find = (item: number): number => {
    let at = item;
    for (let up = parent[at] ?? at; up !== at; up = parent[at] ?? at) {
      parent[at] = parent[up] ?? up;
      at = up;
    }
    return at;
  };
  return { find, unite: (a: number, b: number) => void (parent[find(a)] = find(b)) };
}

interface Skin {
  readonly name: string;
  readonly joint: unknown;
  readonly faces: Faces;
  readonly box: Box;
  readonly inside: (x: number, y: number, z: number) => boolean;
}

/** The pieces of a part that share no corner. */
function split({ name, faces, joint }: Solid): Skin[] {
  const { places, corners } = faces;
  const ids = new Map<string, number>();
  const spots = Array.from(corners, (corner) => {
    const key = [0, 1, 2].map((axis) => Math.round((places[corner * 3 + axis] ?? 0) * 2e4)).join(" ");
    const id = ids.get(key) ?? ids.size;
    ids.set(key, id);
    return id;
  });
  const { find, unite } = createSets(ids.size);
  for (const [at, spot] of spots.entries()) unite(spot, spots[at - (at % 3)] ?? spot);
  const pieces = Map.groupBy(corners.keys(), (at) => find(spots[at] ?? 0));
  return [...pieces.values()].map((list) => {
    const own: Faces = { ...faces, corners: Uint32Array.from(list, (at) => corners[at] ?? 0) };
    const box = boxOf(Array.from(own.corners, (corner): Way => [places[corner * 3] ?? 0, places[corner * 3 + 1] ?? 0, places[corner * 3 + 2] ?? 0]));
    return { name, joint, faces: own, box, inside: createInside(own) };
  });
}

/** A gap of this many meters still counts as a touch. */
const reach = 0.0015;
const grow = ({ low, high }: Box): Box => ({
  low: [low[0] - reach, low[1] - reach, low[2] - reach],
  high: [high[0] + reach, high[1] + reach, high[2] + reach],
});

/** Whether the surface of one gets into the other, or almost, at places this far from each other. */
function doesEnter({ faces: { places, corners } }: Skin, other: Skin, step: number): boolean {
  const room = grow(other.box);
  const spot = (corner: number): Way => {
    const at = (corners[corner] ?? 0) * 3;
    return [places[at] ?? 0, places[at + 1] ?? 0, places[at + 2] ?? 0];
  };
  for (let at = 0; at < corners.length; at += 3) {
    const [a, b, c] = [spot(at), spot(at + 1), spot(at + 2)];
    if (!doMeet(boxOf([a, b, c]), room) && !isIn(room, a)) continue;
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const way = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx] as const;
    const size = Math.hypot(...way) / reach || 1;
    const longest = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz));
    const count = Math.max(1, Math.ceil(longest / step));
    for (let row = 0; row < count; row++) {
      for (let column = 0; column < count - row; column++) {
        const [u, v] = [(row + 1 / 3) / count, (column + 1 / 3) / count];
        const place: Way = [
          a[0] + ux * u + vx * v + way[0] / size,
          a[1] + uy * u + vy * v + way[1] / size,
          a[2] + uz * u + vz * v + way[2] / size,
        ];
        if (isIn(other.box, place) && other.inside(...place)) return true;
      }
    }
  }
  return false;
}

/** Groups of pieces that reach nothing else of the vehicle. */
export function findLoose(solids: readonly Solid[]): { readonly names: readonly string[]; readonly at: Way; readonly size: Way }[] {
  const skins = solids.flatMap(split);
  const { find, unite } = createSets(skins.length);
  const look = (step: number) => {
    for (const [one, skin] of skins.entries()) {
      for (const [two, other] of skins.entries()) {
        if (two >= one) break;
        if (find(one) === find(two) || !doMeet(grow(skin.box), other.box)) continue;
        if (doesEnter(skin, other, step) || doesEnter(other, skin, step)) unite(one, two);
      }
    }
  };
  /** From the largest one, which is the vehicle. */
  const list = () =>
    [...Map.groupBy(skins.entries(), ([at]) => find(at))]
      .map(([id, group]) => {
        const own = group.map(([, skin]) => skin);
        const { low, high } = boxOf(own.flatMap(({ box }) => [box.low, box.high]));
        const size: Way = [high[0] - low[0], high[1] - low[1], high[2] - low[2]];
        const at: Way = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2];
        return { id, own, at, size, names: [...new Set(own.map(({ name }) => name))] };
      })
      .sort((a, b) => Math.hypot(...b.size) - Math.hypot(...a.size));
  // This joins nearly all of them, and the fine look is for those that are left.
  look(0.01);
  const groups = list();
  // The wheel of a car hangs from its joint, without an axle.
  for (const joint of new Set(skins.map((skin) => skin.joint))) {
    const held = groups.find(({ own }) => own.some((skin) => skin.joint === joint));
    if (joint !== undefined && held !== undefined) unite(held.id, groups[0]?.id ?? held.id);
  }
  look(0.004);
  return list().slice(1);
}

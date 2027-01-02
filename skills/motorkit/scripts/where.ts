/** Answers which part is in a place or under a pixel. Places are in the axes of the files, in meters. */
import { toFile } from "./looks.ts";
import type { Way } from "./looks.ts";
import type { Piece } from "./pack.ts";
import type { Camera } from "./vehicle.ts";

export const along = (from: Way, way: Way, far: number): Way => [from[0] + way[0] * far, from[1] + way[1] * far, from[2] + way[2] * far];
export const less = (a: Way, b: Way): Way => along(a, b, -1);
export const dot = (a: Way, b: Way) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Way, b: Way): Way => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (way: Way): Way => along([0, 0, 0], way, 1 / (Math.hypot(...way) || 1));

/** The corners of each face of a part. */
function* trianglesOf({ faces: { places, corners } }: Piece): Generator<readonly [Way, Way, Way]> {
  const spot = (corner: number): Way => {
    const at = (corners[corner] ?? 0) * 3;
    return [places[at] ?? 0, places[at + 1] ?? 0, places[at + 2] ?? 0];
  };
  for (let at = 0; at < corners.length; at += 3) yield [spot(at), spot(at + 1), spot(at + 2)];
}

/** The parts that are this close to a place, from the closest one. */
export function findNear(pieces: readonly Piece[], place: Way, reach: number): { name: string; far: number }[] {
  const near = pieces.map((piece) => {
    let far = Infinity;
    for (const [a, b, c] of trianglesOf(piece)) {
      const middle = along(along(along([0, 0, 0], a, 1 / 3), b, 1 / 3), c, 1 / 3);
      for (const spot of [a, b, c, middle]) far = Math.min(far, Math.hypot(...less(spot, place)));
    }
    return { name: piece.name, far };
  });
  return near.filter(({ far }) => far < reach).sort((a, b) => a.far - b.far);
}

/** Where the eye is, and the way that goes through a pixel. */
function aim(camera: Camera, x: number, y: number, [width, height]: readonly [number, number]): { from: Way; way: Way } {
  if ("focal" in camera) {
    const [w = 1, h = 1] = camera.size;
    const by = Math.min(width / w, height / h);
    const [u, v] = [(x - (width - w * by) / 2) / by, (y - (height - h * by) / 2) / by];
    const [ahead, up] = [toFile(camera.ahead), toFile(camera.up)];
    const middle = along([0, 0, 0], ahead, camera.focal);
    const wide = along(middle, cross(ahead, up), u - (camera.center[0] ?? 0));
    return { from: toFile(camera.at), way: unit(along(wide, up, (camera.center[1] ?? 0) - v)) };
  }
  const [from, to, fov] = [toFile(camera[0]), toFile(camera[1]), camera[2]];
  const ahead = unit(less(to, from));
  const right = unit(cross(ahead, [0, 1, 0]));
  const tall = Math.tan((fov * Math.PI) / 360);
  const wide = along(ahead, right, ((2 * (x + 0.5)) / width - 1) * tall * (width / height));
  return { from, way: unit(along(wide, cross(right, ahead), (1 - (2 * (y + 0.5)) / height) * tall)) };
}

/** The parts under a pixel of the studio and where the line of sight meets them, from the closest one. */
export function findUnder(pieces: readonly Piece[], camera: Camera, x: number, y: number, size: readonly [number, number]) {
  const { from, way } = aim(camera, x, y, size);
  const found: { name: string; far: number; at: Way }[] = [];
  for (const piece of pieces) {
    let nearest = Infinity;
    for (const [a, b, c] of trianglesOf(piece)) {
      const [u, v] = [less(b, a), less(c, a)];
      const h = cross(way, v);
      const size = dot(u, h);
      if (Math.abs(size) < 1e-12) continue;
      const s = less(from, a);
      const one = dot(s, h) / size;
      const q = cross(s, u);
      const two = dot(way, q) / size;
      const far = dot(v, q) / size;
      if (one >= 0 && two >= 0 && one + two <= 1 && far > 0) nearest = Math.min(nearest, far);
    }
    if (nearest < Infinity) found.push({ name: piece.name, far: nearest, at: along(from, way, nearest) });
  }
  return found.sort((a, b) => a.far - b.far);
}

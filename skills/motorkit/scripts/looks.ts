/** Looks at a vehicle from many directions: which faces are in sight, and which corners are dark. */

export type Way = readonly [x: number, y: number, z: number];

/** From the axes of the parts to the ones of the files, which are Y up with the nose toward +Z. */
export const toFile = ([x = 0, y = 0, z = 0]: readonly number[]): Way => [x, z, -y];
export const toParts = ([x = 0, y = 0, z = 0]: readonly number[]): Way => [x, -z, y];

/** Corners in meters, with the way that each one faces, and the three of each face. */
export interface Faces {
  readonly places: Float32Array;
  readonly normals: Float32Array;
  readonly corners: Uint32Array;
  /** It hides nothing of what is behind it. */
  readonly isGlass: boolean;
}

export interface Frame {
  readonly center: Way;
  readonly radius: number;
}

/** Directions toward the eye, spread evenly over a sphere. */
export function spread(count: number): Way[] {
  return Array.from({ length: count }, (_, at) => {
    const up = 1 - (2 * at + 1) / count;
    const turn = at * Math.PI * (3 - Math.sqrt(5));
    const flat = Math.sqrt(1 - up * up);
    return [flat * Math.cos(turn), up, flat * Math.sin(turn)];
  });
}

/** A ball around everything, so that pictures of two versions fall on each other. */
export function frameOf(all: readonly Faces[]): Frame {
  const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const { places } of all) {
    for (const [at, value] of places.entries()) {
      low[at % 3] = Math.min(low[at % 3] ?? 0, value);
      high[at % 3] = Math.max(high[at % 3] ?? 0, value);
    }
  }
  const [x = 0, y = 0, z = 0] = low.map((value, axis) => (value + (high[axis] ?? 0)) / 2);
  return { center: [x, y, z], radius: Math.hypot(...low.map((value, axis) => (high[axis] ?? 0) - value)) / 2 + 0.02 };
}

/**
 * A flat picture from one direction: which face is in each point, and how close it is. With `isInside`
 * it shows the backs of the faces, which a game does not draw.
 */
export function picture(all: readonly Faces[], [x, y, z]: Way, point: number, { center, radius }: Frame, isInside = false) {
  // Two axes across the direction.
  const flat = Math.hypot(x, z) || 1;
  const [ax, az] = [z / flat, -x / flat];
  const [bx, by, bz] = [y * az, z * ax - x * az, -y * ax];
  const wide = Math.ceil((radius * 2) / point) + 2;
  const [left, low] = [
    (center[0] * ax + center[2] * az) / point - wide / 2,
    (center[0] * bx + center[1] * by + center[2] * bz) / point - wide / 2,
  ];
  const depth = new Float32Array(wide * wide).fill(-Infinity);
  const owner = new Int32Array(wide * wide).fill(-1);
  const wasDrawn = all.map(({ corners }) => new Uint8Array(corners.length / 3));
  let first = 0;
  for (const [which, { places, corners, isGlass }] of all.entries()) {
    const spots = new Float32Array(places.length);
    for (let at = 0; at < places.length; at += 3) {
      const [px = 0, py = 0, pz = 0] = [places[at], places[at + 1], places[at + 2]];
      spots[at] = (px * ax + pz * az) / point - left;
      spots[at + 1] = (px * bx + py * by + pz * bz) / point - low;
      spots[at + 2] = px * x + py * y + pz * z;
    }
    const drawn = wasDrawn[which] ?? new Uint8Array();
    for (let at = 0; at < corners.length; at += 3) {
      const a = (corners[at] ?? 0) * 3;
      const b = (corners[at + (isInside ? 2 : 1)] ?? 0) * 3;
      const c = (corners[at + (isInside ? 1 : 2)] ?? 0) * 3;
      const [au = 0, av = 0, ad = 0] = [spots[a], spots[a + 1], spots[a + 2]];
      const [bu = 0, bv = 0, bd = 0] = [spots[b], spots[b + 1], spots[b + 2]];
      const [cu = 0, cv = 0, cd = 0] = [spots[c], spots[c + 1], spots[c + 2]];
      const area = (bu - au) * (cv - av) - (cu - au) * (bv - av);
      // A face without area is only a line.
      if (area < 1e-9) continue;
      const [right, high] = [Math.max(au, bu, cu), Math.max(av, bv, cv)];
      for (let v = Math.ceil(Math.min(av, bv, cv)); v <= high; v++) {
        for (let u = Math.ceil(Math.min(au, bu, cu)); u <= right; u++) {
          const one = (bu - u) * (cv - v) - (cu - u) * (bv - v);
          const two = (cu - u) * (av - v) - (au - u) * (cv - v);
          const three = area - one - two;
          if (one < 0 || two < 0 || three < 0) continue;
          drawn[at / 3] = 1;
          if (isGlass) continue;
          const close = (one * ad + two * bd + three * cd) / area;
          const place = v * wide + u;
          if (close <= (depth[place] ?? 0)) continue;
          depth[place] = close;
          owner[place] = first + at / 3;
        }
      }
    }
    first += corners.length / 3;
  }
  return {
    wide,
    depth,
    owner,
    wasDrawn,
    /** How far behind the nearest face a place is, in meters. */
    behind: (px: number, py: number, pz: number): number => {
      const u = Math.round((px * ax + pz * az) / point - left);
      const v = Math.round((px * bx + py * by + pz * bz) / point - low);
      return (depth[v * wide + u] ?? -Infinity) - (px * x + py * y + pz * z);
    },
    /** Where a point of the picture is, in meters. */
    locate: (place: number, close: number): Way => {
      const [u, v] = [((place % wide) + left) * point, (Math.floor(place / wide) + low) * point];
      return [u * ax + v * bx + close * x, v * by + close * y, u * az + v * bz + close * z];
    },
  };
}

/**
 * The corners of the faces that somebody can see from some direction. A face that is too small for
 * the points of a picture stays unless another one is over it in all of them. With `isWide` the next
 * ones stay too: where two parts cross, each one goes on a bit inside of the other, and no slit opens
 * between them when they lose triangles.
 */
export function keepSeen(all: readonly Faces[], isWide = true, directions = 110, point = 0.006): Uint32Array[] {
  const seen = all.map(({ corners }) => new Uint8Array(corners.length / 3));
  const starts = all.reduce<number[]>((list, { corners }) => [...list, (list.at(-1) ?? 0) + corners.length / 3], [0]);
  const frame = frameOf(all);
  for (const way of spread(directions)) {
    const { owner, wasDrawn, behind } = picture(all, way, point, frame);
    for (const face of owner) {
      if (face < 0) continue;
      const which = starts.findLastIndex((start) => start <= face);
      const marks = seen[which];
      if (marks !== undefined) marks[face - (starts[which] ?? 0)] = 1;
    }
    for (const [which, { places, corners, isGlass }] of all.entries()) {
      const [marks, drawn] = [seen[which], wasDrawn[which]];
      if (marks === undefined || drawn === undefined) continue;
      for (let face = 0; face < drawn.length; face++) {
        if (marks[face] === 1 || (drawn[face] === 1 && !isGlass)) continue;
        const spot = (turn: number, axis: number) => places[(corners[face * 3 + turn] ?? 0) * 3 + axis] ?? 0;
        const [x = 0, y = 0, z = 0] = [0, 1, 2].map((axis) => (spot(0, axis) + spot(1, axis) + spot(2, axis)) / 3);
        const [ux = 0, uy = 0, uz = 0] = [0, 1, 2].map((axis) => spot(1, axis) - spot(0, axis));
        const [vx = 0, vy = 0, vz = 0] = [0, 1, 2].map((axis) => spot(2, axis) - spot(0, axis));
        const facing = (uy * vz - uz * vy) * way[0] + (uz * vx - ux * vz) * way[1] + (ux * vy - uy * vx) * way[2];
        if (facing > 0 && behind(x, y, z) < point) marks[face] = 1;
      }
    }
  }
  return all.map(({ places, corners }, which) => {
    const marks = seen[which] ?? new Uint8Array();
    const isSeen = (at: number) => marks[Math.floor(at / 3)] === 1;
    const near = new Uint8Array(places.length / 3);
    for (const [at, corner] of corners.entries()) if (isWide && isSeen(at)) near[corner] = 1;
    return corners.filter((_, at) => isSeen(at) || [0, 1, 2].some((turn) => near[corners[at - (at % 3) + turn] ?? 0] === 1));
  });
}

/** How much light from around reaches each corner, from 0 to 1. */
export function findShade(all: readonly Faces[], directions = 80, point = 0.012): Float32Array[] {
  const light = all.map(({ places }) => new Float32Array(places.length / 3));
  const whole = all.map(({ places }) => new Float32Array(places.length / 3));
  const frame = frameOf(all);
  // Each look starts a bit over the surface, which would hide itself.
  const lift = 0.012;
  for (const way of spread(directions)) {
    const { behind } = picture(all, way, point, frame);
    for (const [which, { places, normals }] of all.entries()) {
      const [lit, sum] = [light[which], whole[which]];
      if (lit === undefined || sum === undefined) continue;
      for (let corner = 0; corner < lit.length; corner++) {
        const at = corner * 3;
        const [nx = 0, ny = 0, nz = 0] = [normals[at], normals[at + 1], normals[at + 2]];
        const facing = nx * way[0] + ny * way[1] + nz * way[2];
        if (facing <= 0.05) continue;
        sum[corner] = (sum[corner] ?? 0) + facing;
        const [x = 0, y = 0, z = 0] = [places[at], places[at + 1], places[at + 2]];
        if (behind(x + nx * lift, y + ny * lift, z + nz * lift) < lift) lit[corner] = (lit[corner] ?? 0) + facing;
      }
    }
  }
  return light.map((lit, which) => lit.map((value, corner) => value / Math.max(1e-6, whole[which]?.[corner] ?? 1)));
}

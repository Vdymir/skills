/** Where each photo was taken from, and where each thing that they show is, in the axes of the parts. */
import type { PhotoCamera } from "./vehicle.ts";

export interface Photo {
  readonly size: readonly number[];
  /** A guess of where the camera was. Half a meter off is fine. */
  readonly from: readonly number[];
  /** Its length as if the film were 36 mm wide, which the file of the photo often tells. */
  readonly lens?: number;
  /** The middle of the lens is not the middle of the picture. */
  readonly isCropped?: boolean;
}
export interface Mark {
  /** A guess of its place on the left side, 5 cm off or less. With x = 0 it stays in the middle. */
  readonly at: readonly number[];
  /** The physics or a data sheet decide it, such as an axle: it gives the scale. */
  readonly isKnown?: boolean;
  /** Its pixel in each photo. «side right» is its mirror, on the right side of the vehicle. */
  readonly seen: Readonly<Record<string, readonly number[]>>;
}
export interface Job {
  readonly photos: Readonly<Record<string, Photo>>;
  readonly points: Readonly<Record<string, Mark>>;
}
export interface Found {
  readonly at: readonly number[];
  /** How many meters it may be off, in each direction. */
  readonly spread: readonly number[];
  /** How many pixels away from its mark it falls in each photo. */
  readonly off: Readonly<Record<string, number>>;
}

const dot = (a: readonly number[], b: readonly number[]) =>
  (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);
const cross = (a: readonly number[], b: readonly number[]): [number, number, number] => {
  const [ax = 0, ay = 0, az = 0] = a;
  const [bx = 0, by = 0, bz = 0] = b;
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
};
const scale = (a: readonly number[], by: number) => a.map((value) => value * by);
const add = (a: readonly number[], b: readonly number[]) =>
  a.map((value, way) => value + (b[way] ?? 0));
const mirror = ([x = 0, y = 0, z = 0]: readonly number[]) => [-x, y, z];
const split = (name: string) => {
  const isRight = name.endsWith(" right");
  return { photo: isRight ? name.slice(0, -6) : name, isRight };
};

/** The pixel of a place. */
export function see(camera: PhotoCamera, place: readonly number[]): [number, number] {
  const away = add(place, scale(camera.at, -1));
  const depth = Math.max(0.05, dot(away, camera.ahead));
  const [x = 0, y = 0] = camera.center;
  return [
    x + (camera.focal * dot(away, cross(camera.ahead, camera.up))) / depth,
    y - (camera.focal * dot(away, camera.up)) / depth,
  ];
}

/** The line of everything that a pixel may be. */
function look(camera: PhotoCamera, [x = 0, y = 0]: readonly number[]) {
  const [middle = 0, level = 0] = camera.center;
  const way = add(
    scale(camera.ahead, camera.focal),
    add(scale(cross(camera.ahead, camera.up), x - middle), scale(camera.up, level - y)),
  );
  return { from: camera.at, way: scale(way, 1 / Math.hypot(...way)) };
}

const lookOf = (
  cameras: Readonly<Record<string, PhotoCamera>>,
  name: string,
  pixel: readonly number[],
) => {
  const { photo, isRight } = split(name);
  const camera = cameras[photo];
  if (camera === undefined) throw new Error(`No photo is called ${photo}`);
  const { from, way } = look(camera, pixel);
  return isRight ? { from: mirror(from), way: mirror(way) } : { from, way };
};

/** The place on the left side where several looks meet, and how far from it the worst one passes. */
export function meet(
  cameras: Readonly<Record<string, PhotoCamera>>,
  seen: readonly (readonly [name: string, pixel: readonly number[]])[],
): { at: number[]; gap: number } {
  const looks = seen.map(([name, pixel]) => lookOf(cameras, name, pixel));
  const sides = [0, 1, 2].map(() => [0, 0, 0]);
  const goal = [0, 0, 0];
  for (const { from, way } of looks) {
    for (const row of [0, 1, 2]) {
      for (const column of [0, 1, 2]) {
        const part = (row === column ? 1 : 0) - (way[row] ?? 0) * (way[column] ?? 0);
        (sides[row] ?? [])[column] = (sides[row]?.[column] ?? 0) + part;
        goal[row] = (goal[row] ?? 0) + part * (from[column] ?? 0);
      }
    }
  }
  const at = invert(sides).map((row) => dot(row, goal));
  const gaps = looks.map(({ from, way }) => Math.hypot(...cross(add(at, scale(from, -1)), way)));
  return { at, gap: Math.max(...gaps) };
}

/** The place where a look crosses a plane, such as x = 0.17. */
export function crossPlane(
  cameras: Readonly<Record<string, PhotoCamera>>,
  name: string,
  pixel: readonly number[],
  axis: 0 | 1 | 2,
  value: number,
): number[] {
  const { from, way } = lookOf(cameras, name, pixel);
  return add(from, scale(way, (value - (from[axis] ?? 0)) / (way[axis] ?? 1)));
}

function invert(matrix: readonly (readonly number[])[]): number[][] {
  const size = matrix.length;
  const rows = matrix.map((row, at) => [
    ...row,
    ...row.map((_, column) => (column === at ? 1 : 0)),
  ]);
  for (let at = 0; at < size; at++) {
    let best = at;
    for (let row = at + 1; row < size; row++) {
      if (Math.abs(rows[row]?.[at] ?? 0) > Math.abs(rows[best]?.[at] ?? 0)) best = row;
    }
    const pivot = rows[best] ?? [];
    rows[best] = rows[at] ?? [];
    const by = pivot[at] || 1e-12;
    rows[at] = pivot.map((value) => value / by);
    for (let row = 0; row < size; row++) {
      const times = rows[row]?.[at] ?? 0;
      if (row === at || times === 0) continue;
      rows[row] = (rows[row] ?? []).map(
        (value, column) => value - times * (rows[at]?.[column] ?? 0),
      );
    }
  }
  return rows.map((row) => row.slice(size));
}

/** Least squares by Levenberg and Marquardt, with the slopes taken by small steps. */
function minimize(errorsOf: (values: readonly number[]) => number[], start: readonly number[]) {
  const costOf = (errors: readonly number[]) =>
    errors.reduce((sum, error) => sum + error * error, 0);
  let values = [...start];
  let errors = errorsOf(values);
  let cost = costOf(errors);
  let damping = 1e-2;
  let squares: number[][] = [];
  for (let round = 0; round < 150; round++) {
    const slopes = values.map((value, at) => {
      const step = Math.max(1e-6, Math.abs(value) * 1e-6);
      const moved = errorsOf(values.with(at, value + step));
      return moved.map((error, row) => (error - (errors[row] ?? 0)) / step);
    });
    squares = slopes.map((a) =>
      slopes.map((b) => a.reduce((sum, value, row) => sum + value * (b[row] ?? 0), 0)),
    );
    const pull = slopes.map((slope) =>
      slope.reduce((sum, value, row) => sum - value * (errors[row] ?? 0), 0),
    );
    const before = cost;
    for (let attempt = 0; attempt < 10 && cost === before; attempt++) {
      const steep = squares.map((row, at) => row.with(at, (row[at] ?? 0) * (1 + damping) + 1e-12));
      const change = invert(steep).map((row) =>
        row.reduce((sum, value, at) => sum + value * (pull[at] ?? 0), 0),
      );
      const tried = values.map((value, at) => value + (change[at] ?? 0));
      const left = errorsOf(tried);
      const now = costOf(left);
      if (now < cost)
        [values, errors, cost, damping] = [tried, left, now, Math.max(1e-9, damping / 4)];
      else damping *= 5;
    }
    if (before - cost < 1e-5 * before) break;
  }
  return { values, cost, squares };
}

/** A wrong mark pulls as a mark that is a bit off, and not as much as it is wrong. */
const soften = (error: number, limit = 2.5) => {
  const size = Math.abs(error);
  return size <= limit ? error : Math.sign(error) * Math.sqrt(2 * limit * size - limit * limit);
};

/** Nine numbers for each camera: its place, where it looks, how much it is turned and its lens. */
function readCamera(values: readonly number[], size: readonly number[]): PhotoCamera {
  const [x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, length = 0, middle = 0, level = 0] =
    values;
  const ahead = [Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const flat = [Math.cos(yaw), -Math.sin(yaw), 0];
  const above = cross(flat, ahead);
  const up = add(scale(flat, Math.sin(roll)), scale(above, Math.cos(roll)));
  return { at: [x, y, z], ahead, up, focal: Math.exp(length), center: [middle, level], size };
}

/** Finds every camera and every place that is not known. Each one needs six marks or more. */
export function solve({ photos, points }: Job): {
  cameras: Record<string, PhotoCamera>;
  places: Record<string, Found>;
} {
  const names = Object.keys(photos);
  const marks = Object.entries(points).flatMap(([name, { at, seen }]) =>
    Object.entries(seen).map(([where, [x = 0, y = 0, loose]]) => {
      const { photo, isRight } = split(where);
      const size = photos[photo]?.size;
      if (size === undefined) throw new Error(`${name} is seen in ${photo}, which is not a photo`);
      return { name, where, photo, isRight, at, x, y, loose: loose ?? Math.max(...size) * 0.0025 };
    }),
  );
  const middle = [0, 1, 2].map((way) => {
    const all = Object.values(points).map(({ at }) => (way === 0 ? 0 : (at[way] ?? 0)));
    return (Math.min(...all) + Math.max(...all)) / 2;
  });
  const missOf = (camera: PhotoCamera, place: readonly number[], mark: (typeof marks)[number]) => {
    const [x, y] = see(camera, mark.isRight ? mirror(place) : place);
    return [x - mark.x, y - mark.y] as const;
  };

  // First each camera alone with the guesses, from several lenses, because a long one from far away
  // and a short one from close look alike until all the photos have to agree.
  const guesses = names.map((name) => {
    const { from, size, lens, isCropped = false } = photos[name] ?? { from: [], size: [] };
    const [width = 1, height = 1] = size;
    const own = marks.filter(({ photo }) => photo === name);
    if (own.length < 6) throw new Error(`${name} needs 6 marks or more, and it has ${own.length}`);
    const way = add(middle, scale(from, -1));
    const turn = [
      Math.atan2(way[0] ?? 0, way[1] ?? 0),
      Math.asin((way[2] ?? 0) / Math.hypot(...way)),
      0,
    ];
    const known = lens === undefined ? undefined : (lens * Math.max(width, height)) / 36;
    const free = isCropped ? Math.max(width, height) * 0.2 : 0.5;
    const spreads = [1.5, 1.5, 1.5, 0.6, 0.6, 0.3, lens === undefined ? 0.6 : 0.04, free, free];
    const tries = (
      known === undefined ? [1, 1.8, 3].map((times) => times * Math.max(width, height)) : [known]
    ).map((focal) => {
      const start = [...from, ...turn, Math.log(focal), width / 2, height / 2];
      const { values, cost } = minimize((tried) => {
        const camera = readCamera(tried, size);
        const misses = own.flatMap((mark) =>
          missOf(camera, mark.at, mark).map((miss) => soften(miss / (mark.loose * 4))),
        );
        return [
          ...misses,
          ...tried.map((value, at) => (value - (start[at] ?? 0)) / (spreads[at] ?? 1)),
        ];
      }, start);
      return { start, values, cost };
    });
    const best = tries.reduce((a, b) => (b.cost < a.cost ? b : a));
    return { ...best, size, spreads };
  });

  // Then everything at once. A place in the middle does not leave it.
  const free = Object.entries(points).flatMap(([name, { at, isKnown }]) =>
    isKnown
      ? []
      : at.flatMap((value, way) => (way === 0 && value === 0 ? [] : [{ name, way, value }])),
  );
  const start = [...guesses.flatMap(({ values }) => values), ...free.map(({ value }) => value)];
  const read = (values: readonly number[]) => {
    const cameras = Object.fromEntries(
      names.map(
        (name, at) =>
          [name, readCamera(values.slice(at * 9, at * 9 + 9), guesses[at]?.size ?? [])] as const,
      ),
    );
    const places = Object.fromEntries(
      Object.entries(points).map(([name, { at }]) => [name, [...at]]),
    );
    for (const [at, { name, way }] of free.entries())
      (places[name] ?? [])[way] = values[names.length * 9 + at] ?? 0;
    return { cameras, places };
  };
  const { values, squares } = minimize((tried) => {
    const { cameras, places } = read(tried);
    const misses = marks.flatMap((mark) => {
      const camera = cameras[mark.photo];
      if (camera === undefined) return [0, 0];
      return missOf(camera, places[mark.name] ?? [], mark).map((miss) => soften(miss / mark.loose));
    });
    const ties = guesses.flatMap(({ start: guess, spreads }, at) =>
      guess.map((value, way) => ((tried[at * 9 + way] ?? 0) - value) / (spreads[way] ?? 1)),
    );
    return [
      ...misses,
      ...ties,
      ...free.map(({ value }, at) => ((tried[names.length * 9 + at] ?? 0) - value) / 0.25),
    ];
  }, start);

  const { cameras, places } = read(values);
  const doubts = invert(squares).map((row, at) => Math.sqrt(Math.max(0, row[at] ?? 0)));
  const found = Object.entries(places).map(([name, at]): [string, Found] => {
    const spread = [0, 0, 0];
    for (const [index, { name: whose, way }] of free.entries()) {
      if (whose === name) spread[way] = doubts[names.length * 9 + index] ?? 0;
    }
    const own = marks.filter((mark) => mark.name === name);
    const off = own.flatMap((mark): [string, number][] => {
      const camera = cameras[mark.photo];
      return camera === undefined ? [] : [[mark.where, Math.hypot(...missOf(camera, at, mark))]];
    });
    return [name, { at, spread, off: Object.fromEntries(off) }];
  });
  return { cameras, places: Object.fromEntries(found) };
}

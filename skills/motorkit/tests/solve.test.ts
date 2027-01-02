import { describe, expect, test } from "bun:test";
import type { PhotoCamera } from "../scripts/vehicle.ts";
import { crossPlane, meet, see, solve } from "../scripts/solve.ts";
import type { Job, Mark } from "../scripts/solve.ts";

/** A camera that looks at a place, without the turn of a hand. */
function aim(
  at: readonly number[],
  to: readonly number[],
  focal: number,
  size: readonly number[],
  center = size.map((side) => side / 2),
): PhotoCamera {
  const way = to.map((value, axis) => value - (at[axis] ?? 0));
  const ahead = way.map((value) => value / Math.hypot(...way));
  const [x = 0, y = 0, z = 0] = ahead;
  const flat = Math.hypot(x, y);
  return { at, ahead, up: [(-x * z) / flat, (-y * z) / flat, flat], focal, center, size };
}

const cameras = {
  side: aim([-3.1, -0.3, 0.8], [0, 0, 0.55], 1700, [1280, 960]),
  front34: aim([1.6, -2.4, 1.3], [0.1, -0.1, 0.6], 1500, [1200, 1300], [520, 700]),
  front: aim([0.2, -3.4, 1.1], [0, -0.3, 0.6], 1900, [1280, 1280]),
  rear: aim([-0.7, 3, 1.2], [0, 0.2, 0.6], 1600, [1280, 1280]),
};
/** A motorcycle in a few points: some that the physics knows and others to find. */
const known = {
  "front axle": [0.1, -0.69, 0.3],
  "rear axle": [0.12, 0.69, 0.31],
  "front tire": [0, -0.69, 0.6],
  "rear tire": [0, 0.69, 0.62],
};
const unknown = {
  "lamp tip": [0.05, -0.8, 0.8],
  "lamp corner": [0.2, -0.62, 0.9],
  mirror: [0.36, -0.5, 1.1],
  "screen top": [0, -0.42, 1.13],
  "bar end": [0.33, -0.33, 0.86],
  "tank peak": [0, 0, 1],
  indicator: [0.27, -0.45, 0.6],
  "tail tip": [0, 0.94, 1.02],
  "tail corner": [0.06, 0.9, 0.98],
  peg: [0.29, 0.3, 0.38],
};

/** The marks that somebody would make: in the photos that show each side, and a pixel off. */
function markAll(off: number): Job {
  let seed = 7;
  const shake = () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return (seed / 2_147_483_647 - 0.5) * 2;
  };
  const mark = ([x = 0, y = 0, z = 0]: readonly number[], isKnown: boolean): Mark => {
    const seen = (Object.keys(cameras) as (keyof typeof cameras)[]).flatMap((name) =>
      [false, true].flatMap((isRight) => {
        const isHidden = x === 0 ? isRight : isRight ? name === "front34" : name === "side";
        if (isHidden) return [];
        const [u, v] = see(cameras[name], [isRight ? -x : x, y, z]);
        return [
          [isRight ? `${name} right` : name, [u + shake() * off, v + shake() * off]] as const,
        ];
      }),
    );
    const guess = [x, y, z].map((value, axis) =>
      isKnown || (axis === 0 && x === 0) ? value : value + shake() * 0.05,
    );
    return { at: guess, isKnown, seen: Object.fromEntries(seen) };
  };
  return {
    photos: Object.fromEntries(
      Object.entries(cameras).map(([name, { at, size }]) => [
        name,
        {
          size,
          from: at.map((value) => value * 1.1 + shake() * 0.2),
          isCropped: name === "front34",
        },
      ]),
    ),
    points: Object.fromEntries([
      ...Object.entries(known).map(([name, at]) => [name, mark(at, true)] as const),
      ...Object.entries(unknown).map(([name, at]) => [name, mark(at, false)] as const),
    ]),
  };
}
const gapOf = (a: readonly number[] = [], b: readonly number[] = []) =>
  Math.hypot(...a.map((value, axis) => value - (b[axis] ?? 0)));

describe("photos", () => {
  test("a place goes to its pixel and comes back from two of them", () => {
    const at = [0.2, -0.6, 0.9];
    const seen = [
      ["front", see(cameras.front, at)],
      ["side right", see(cameras.side, [-0.2, -0.6, 0.9])],
    ] as const;
    const found = meet(cameras, seen);
    expect(gapOf(found.at, at)).toBeLessThan(1e-6);
    expect(found.gap).toBeLessThan(1e-6);
    expect(gapOf(crossPlane(cameras, ...seen[1], 0, 0.2), at)).toBeLessThan(1e-6);
  });

  test("finds the cameras and the places from marks that are a pixel off", () => {
    const { cameras: found, places } = solve(markAll(1));
    for (const [name, at] of Object.entries(unknown)) {
      expect(`${name} ${gapOf(places[name]?.at, at) < 0.015}`).toBe(`${name} true`);
    }
    for (const [name, { at }] of Object.entries(cameras)) {
      expect(`${name} ${gapOf(found[name]?.at, at) < 0.12}`).toBe(`${name} true`);
    }
  });

  test("a mark on another thing stands out and does not drag the rest", () => {
    const job = markAll(1);
    const mirror = job.points["mirror"];
    if (mirror === undefined) throw new Error("No mirror");
    const [x = 0, y = 0] = mirror.seen["front"] ?? [];
    const points = {
      ...job.points,
      mirror: { ...mirror, seen: { ...mirror.seen, front: [x + 60, y] } },
    };
    const { places } = solve({ ...job, points });
    expect(places["mirror"]?.off["front"]).toBeGreaterThan(40);
    expect(gapOf(places["lamp corner"]?.at, unknown["lamp corner"])).toBeLessThan(0.02);
  });

  test("a place that only one photo shows says that it is not sure", () => {
    const job = markAll(1);
    const peg = job.points["peg"];
    if (peg === undefined) throw new Error("No peg");
    const points = {
      ...job.points,
      peg: { ...peg, seen: { "side right": peg.seen["side right"] ?? [] } },
    };
    const { places } = solve({ ...job, points });
    expect(Math.max(...(places["peg"]?.spread ?? []))).toBeGreaterThan(0.1);
    expect(Math.max(...(places["lamp corner"]?.spread ?? []))).toBeLessThan(0.02);
  });
});

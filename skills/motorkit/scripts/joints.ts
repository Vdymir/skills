/** The poses of a vehicle that are worth a try. Places are in the axes of the files, in meters. */
import type { Pose } from "./checks.ts";
import { toFile } from "./looks.ts";
import type { Way } from "./looks.ts";
import type { Piece } from "./pack.ts";
import type { Move } from "./vehicle.ts";
import { along, cross, dot, less, unit } from "./where.ts";

export interface Motion {
  readonly title: string;
  readonly moving: readonly Piece[];
  readonly still: readonly Piece[];
  readonly poses: readonly Pose[];
}

type Joint = Piece["joints"][number];

/** One joint at one place of its way. */
function createPose(joint: Joint, { turn, slide }: Move, amount: number): Pose {
  const [pivot, axis] = [joint.getWorldTranslation(), unit(toFile(turn ?? slide ?? [0, 0, 1]))];
  const go = (place: Way, by: number): Way => {
    if (slide !== undefined) return along(place, axis, by);
    const from = less(place, pivot);
    const [sine, cosine] = [Math.sin((by * Math.PI) / 180), Math.cos((by * Math.PI) / 180)];
    const turned = along(along([0, 0, 0], from, cosine), cross(axis, from), sine);
    return along(along(turned, axis, dot(axis, from) * (1 - cosine)), pivot, 1);
  };
  const name = `${joint.getName()} at ${Number(amount.toFixed(3))} ${slide === undefined ? "degrees" : "m"}`;
  return { name, go: (place) => go(place, amount), back: (place) => go(place, -amount) };
}

/** Each joint alone, and each one inside of another with both at their ends, as a fork that is pressed while it steers. */
export function listMotions(pieces: readonly Piece[], moves: Readonly<Record<string, Move>>): Motion[] {
  const all = pieces.flatMap(({ joints }) => joints);
  return Object.entries(moves).flatMap(([name, move]) => {
    const joint = all.find((node) => node.getName() === name);
    if (joint === undefined) return [{ title: name, moving: [], still: [], poses: [] }];
    const moving = pieces.filter(({ joints }) => joints.includes(joint));
    const isWheel = ({ most }: Move) => most >= 360;
    // A wheel is the same after a turn, so its spokes and bolts stop at odd places.
    const stops = isWheel(move) ? [11, 23, 37, 53, 90, 180] : [move.most, -move.most, move.most / 2, -move.most / 2];
    const alone: Motion = {
      title: isWheel(move) ? `${name} turns` : `${name} moves ${move.most} ${move.slide === undefined ? "degrees" : "m"} to each side`,
      moving,
      still: pieces.filter((piece) => !moving.includes(piece)),
      poses: stops.map((amount) => createPose(joint, move, amount)),
    };
    const outer = moving[0]?.joints.slice(moving[0].joints.indexOf(joint) + 1).find((node) => node.getName() in moves);
    const around = outer === undefined ? undefined : moves[outer.getName()];
    if (outer === undefined || around === undefined || isWheel(around) || isWheel(move)) return [alone];
    const both: Motion = {
      title: `${name} moves while ${outer.getName()} does`,
      moving,
      still: pieces.filter(({ joints }) => !joints.includes(outer)),
      poses: [around.most, -around.most].flatMap((wide) =>
        [move.most, -move.most].map((far) => {
          const [one, two] = [createPose(joint, move, far), createPose(outer, around, wide)];
          return { name: `${two.name} and ${one.name}`, go: (place) => two.go(one.go(place)), back: (place) => one.back(two.back(place)) };
        }),
      ),
    };
    return [alone, both];
  });
}

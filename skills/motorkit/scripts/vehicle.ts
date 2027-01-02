/**
 * A vehicle is a folder with `vehicle.json` and `parts/*.pipe`. Everything is in meters and in the
 * axes of Bob: Z up, the nose toward -Y and the left side at +X.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { runBob } from "./bob.ts";

export type Spot = readonly [x: number, y: number, z: number];

/** The camera of a real photo, which `photos.ts` finds. Its lens and its size are in pixels. */
export interface PhotoCamera {
  readonly at: readonly number[];
  readonly ahead: readonly number[];
  readonly up: readonly number[];
  readonly focal: number;
  readonly center: readonly number[];
  readonly size: readonly number[];
}
export type Camera = readonly [from: Spot, to: Spot, fov: number] | PhotoCamera;

/** How a joint moves: it turns around an axis, in degrees, or slides along it, in meters. */
export interface Move {
  readonly turn?: Spot;
  readonly slide?: Spot;
  readonly most: number;
}

export interface Vehicle {
  readonly name: string;
  readonly folder: string;
  /** How many triangles each level may have, such as `high` or `far`. */
  readonly levels: Readonly<Record<string, number>>;
  /** Materials that keep all of their triangles when they are near, such as the letters of a plate. */
  readonly keep: readonly string[];
  /** What the physics already decided. The model fits in it and not the other way around. */
  readonly limits: {
    readonly min: Spot;
    readonly max: Spot;
    readonly wheels: readonly {
      readonly center: Spot;
      readonly radius: number;
    }[];
    /** How many degrees a motorcycle has to lean before it touches the ground. */
    readonly lean?: number;
  };
  /** What the game moves, by the names of `90-joints.pipe`. */
  readonly moves: Readonly<Record<string, Move>>;
  /** The cameras that took the pictures of the reference, by the name of its file. */
  readonly cameras: Readonly<Record<string, Camera>>;
}

export function readVehicle(path: string): Vehicle {
  const folder = resolve(path);
  const { levels, keep = [], limits, moves = {}, cameras } = JSON.parse(readFileSync(join(folder, "vehicle.json"), "utf8"));
  return { name: basename(folder), folder, levels, keep, limits, moves, cameras };
}

/** Cameras from a text such as `lamp:2.6,-5,0.9:0.6,-1.9,0.6:8|wheel:5,-1.2,0.5:0.8,-1.2,0.3:9`. */
export function readLooks(text: string): Record<string, Camera> {
  const looks = text.split("|").filter((item) => item !== "");
  return Object.fromEntries(
    looks.map((item): [string, Camera] => {
      const [name = "look", from = "", to = "", fov = "20"] = item.split(":");
      const spot = (numbers: string): Spot => {
        const [x = NaN, y = NaN, z = NaN] = numbers.split(",").map(Number);
        return [x, y, z];
      };
      const camera = [spot(from), spot(to), Number(fov)] as const;
      if (camera.flat().some(Number.isNaN)) throw new Error(`Not a name:x,y,z:x,y,z:fov → ${item}`);
      return [name, camera];
    }),
  );
}

interface Report {
  readonly ok: boolean;
  readonly error?: string;
  readonly parts?: Readonly<
    Record<string, { readonly watertight: boolean; readonly open_at?: readonly number[] }>
  >;
  readonly warnings?: readonly string[];
  readonly log?: readonly string[];
}

/** Prints what the comment at the top of a script says, for somebody who asks or forgets the vehicle. */
export function explain(script: string): never {
  const [comment = ""] = readFileSync(script, "utf8").split("*/");
  console.log(comment.replaceAll(/^(\/\*\*| \* ?)/gm, "").trim());
  process.exit(process.argv.includes("--help") ? 0 : 1);
}

interface Source {
  readonly file: string;
  readonly text: string;
}

/** `"steer_*"` in a group is every part whose name starts like that: Bob wants them one by one. */
function nameParts(sources: readonly Source[]): Source[] {
  const all = sources.map(({ text }) => text).join("\n");
  const names = [...all.matchAll(/^([a-z]\w*) *=(?!=)|\binst\(.*?\bname="(\w+)"/gm)].flatMap(([, part, copy]) => part ?? copy ?? []);
  const expand = (pattern: string) => {
    const like = new RegExp(`^${pattern.replaceAll("*", "\\w*")}$`);
    return [...new Set(names)].filter((name) => like.test(name)).map((name) => `"${name}"`);
  };
  return sources.map(({ file, text }) => ({
    file,
    text: text.replaceAll(/^group\(.*$/gm, (line) => line.replaceAll(/"(\w*\*\w*)"/g, (_, pattern) => expand(pattern).join(","))),
  }));
}

/** Bob says nothing when a function or a part is written twice: it keeps the first function and the last part. */
function findRepeated(sources: readonly Source[]): string[] {
  const places = new Map<string, { file: string; line: number }[]>();
  for (const { file, text } of sources) {
    for (const [at, line] of text.split("\n").entries()) {
      const [, def = "", name] = /^(def +)?(\w+) *(?:\(.*?\) *)?=(?!=)/.exec(line) ?? [];
      // Each file may use the same name for a step of its own.
      if (name === undefined || (def === "" && name.startsWith("_"))) continue;
      const known = places.get(def + name) ?? [];
      const isNew = def !== "" || known.every((place) => place.file !== file);
      if (isNew) places.set(def + name, [...known, { file, line: at + 1 }]);
    }
  }
  return [...places]
    .filter(([, all]) => all.length > 1)
    .map(([name, all]) => `${name} is in ${all.map(({ file, line }) => `${file}:${line}`).join(" and ")}, and only one of them counts`);
}

/** A line without its texts and its comment. */
const codeOf = (line: string) => line.replaceAll(/"[^"]*"/g, '""').replace(/#.*/, "");

/** Bob takes a name that nobody wrote for a word, and then the kit is what fails. Ours have capitals, and its words do not. */
function findUnknown(sources: readonly Source[]): string[] {
  const lines = sources.flatMap(({ file, text }) => text.split("\n").map((line, at) => ({ code: codeOf(line), place: `${file}:${at + 1}` })));
  // What a line names: a function with its parameters, a size, and what goes through a list.
  const names = /^def +(\w+)\((.*?)\) *=|^(\w+) *=|\bfor +(.+?) +in\b/g;
  const known = new Set(lines.flatMap(({ code }) => [...code.matchAll(names)].flatMap(([, ...found]) => found.join(" ").split(/\W+/))));
  const needed = new Map<string, string>();
  for (const { code, place } of lines) {
    for (const [name] of code.matchAll(/(?<![\w.])[a-z_]*[A-Z]\w*/g)) if (!needed.has(name)) needed.set(name, place);
  }
  return [...needed].filter(([name]) => !known.has(name)).map(([name, place]) => `${place} needs ${name}, and it is not in the files that were read`);
}

async function evaluate(input: string, args: readonly string[] = []): Promise<Report> {
  const { text } = await runBob(["eval", "--json", ...args, "-"], input);
  const start = text.indexOf("{");
  if (start < 0) throw new Error(text);
  return JSON.parse(text.slice(start));
}

/** Bob says where a function failed, and not who called it: that is the end of the shortest text with the same mistake. */
async function findCaller(input: string, error: string): Promise<string> {
  const lines = input.split("\n");
  let depth = 0;
  const ends = lines.flatMap((line, at) => {
    const code = codeOf(line);
    depth += code.replaceAll(/[^([{]/g, "").length - code.replaceAll(/[^)\]}]/g, "").length;
    return depth === 0 && code.trim() !== "" ? [at + 1] : [];
  });
  let [low, high] = [0, ends.length - 1];
  while (low < high) {
    const middle = (low + high) >> 1;
    const isThere = (await evaluate(lines.slice(0, ends[middle]).join("\n"))).error === error;
    [low, high] = isThere ? [low, middle] : [middle + 1, high];
  }
  const start = lines.findIndex((line, at) => at >= (ends[low - 1] ?? 0) && /^\w/.test(line));
  return `${/^(?:def +)?\w+/.exec(lines[start] ?? "")?.[0]}, line ${start + 1}`;
}

/**
 * Builds the parts of a vehicle. `00-` files are read by all the others and `90-` files join them, so
 * some parts alone leave those out.
 */
export async function shape(
  { folder }: Vehicle,
  only: readonly string[] = [],
): Promise<{ glb: Uint8Array; report: Report }> {
  const files = readdirSync(join(folder, "parts"))
    .filter((file) => file.endsWith(".pipe"))
    .toSorted()
    .filter((file) => only.length === 0 || file.startsWith("00-") || only.some((name) => file.startsWith(name)));
  const sources = nameParts(files.map((file) => ({ file, text: readFileSync(join(folder, "parts", file), "utf8").trimEnd() })));
  // Bob counts the lines of everything together.
  const locate = (text: string) =>
    text.replace(/\bline (\d+)/g, (_, line) => {
      let rest = Number(line);
      for (const { file, text: part } of sources) {
        const lines = part.split("\n").length;
        if (rest <= lines) return `${file}:${rest}`;
        rest -= lines;
      }
      return `line ${line}`;
    });
  const out = mkdtempSync(join(tmpdir(), "motorkit-"));
  try {
    const glb = join(out, "vehicle.glb");
    const input = sources.map(({ text }) => text).join("\n");
    const report = await evaluate(input, ["--scene", "--out", glb]);
    if (!report.ok) {
      const { error = "Bob does not say why" } = report;
      const text = locate(error);
      throw new Error([text.startsWith("00-") ? `${text}, in ${locate(await findCaller(input, error))}` : text, ...findUnknown(sources)].join("\n"));
    }
    // Parts of a vehicle are close to each other on purpose, and some of them move.
    const warnings = (report.warnings ?? []).filter((warning) => !warning.includes("almost touch")).map(locate);
    return { glb: new Uint8Array(readFileSync(glb)), report: { ...report, warnings: [...findUnknown(sources), ...findRepeated(sources), ...warnings] } };
  } finally {
    rmSync(out, { recursive: true });
  }
}

/**
 * Photographs a vehicle from the cameras of its reference and lays both out side by side.
 *
 *   bun studio.ts <vehicle/> [--ref pictures/] [--views side,front34] [--light sun]
 *     [--parts 10-body,30-wheels] [--look 'lamp:2.6,-5,0.9:0.6,-1.9,0.6:8|wheel:5,-1.2,0.5:0.8,-1.2,0.3:9']
 *     [--crop 'side:0,180,330,200'] [--move 'steering:20|fork:0.04'] [--lit] [--only trim] [--wire body_paint]
 *     [--grid] [--backs] [--since tag] [--built folder/ --level high,low] [--tag name] [--out studio/] [--size 1100x688]
 *
 * It writes <out>/<tag>/sheet.jpg, and crops.jpg, changes.jpg and grid.jpg when they are asked for.
 * Places are in the axes of the parts. It draws the parts as they are. `--built public/coupe --level
 * high,low` draws what `build.ts` wrote there instead, side by side.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { openBrowser } from "./browser.ts";
import { draft } from "./pack.ts";
import type { Order } from "./page.ts";
import { explain, readLooks, readVehicle, shape } from "./vehicle.ts";

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: {
    ref: { type: "string" },
    views: { type: "string" },
    parts: { type: "string", default: "" },
    look: { type: "string", default: "" },
    crop: { type: "string", default: "" },
    move: { type: "string", default: "" },
    built: { type: "string" },
    level: { type: "string", default: "high" },
    light: { type: "string", default: "studio" },
    only: { type: "string", default: "" },
    wire: { type: "string", default: "" },
    lit: { type: "boolean", default: false },
    grid: { type: "boolean", default: false },
    backs: { type: "boolean", default: false },
    since: { type: "string" },
    tag: { type: "string", default: "now" },
    out: { type: "string", default: "studio" },
    size: { type: "string", default: "1100x688" },
    help: { type: "boolean", default: false },
  },
});
const [path] = positionals;
if (path === undefined || values.help) explain(import.meta.path);
const vehicle = readVehicle(path);
const list = (text: string, by = ",") => text.split(by).filter((item) => item !== "");
const numbers = (text: string) => list(text).map(Number);

const looks = readLooks(values.look);
const crops = list(values.crop, "|").map((item) => {
  const [view = "", box = ""] = item.split(":");
  const [x = 0, y = 0, w = 300, h = 188] = numbers(box);
  return [view, x, y, w, h] as const;
});
const moves = list(values.move, "|").map((item) => {
  const [name = "", amount = ""] = item.split(":");
  if (!(name in vehicle.moves)) throw new Error(`vehicle.json has no move ${name}: ${Object.keys(vehicle.moves).join(", ")}`);
  return [name, Number(amount)] as const;
});
const asked = values.views === undefined ? undefined : list(values.views);
const named = asked ?? (values.look === "" ? Object.keys(vehicle.cameras) : []);
const views = [...new Set([...named, ...Object.keys(looks), ...crops.map(([view]) => view)])];

/** The picture of a view in a folder, in whatever format it is. */
const findPicture = (folder: string | undefined, view: string) => {
  if (folder === undefined || !existsSync(folder)) return undefined;
  const name = readdirSync(folder).find((file) => file.replace(extname(file), "") === view);
  return name === undefined ? undefined : join(folder, name);
};
const earlier = values.since === undefined ? undefined : join(values.out, values.since);
const [width = 1100, height = 688] = values.size.split("x").map(Number);
const levels = values.built === undefined ? ["draft"] : list(values.level);
const models = new Map<string, Uint8Array>();
if (values.built === undefined) {
  const { glb, report } = await shape(vehicle, list(values.parts));
  for (const text of [...(report.warnings ?? []), ...(report.log ?? [])]) console.log(text);
  models.set("draft", await draft(glb, vehicle.moves));
} else {
  for (const level of [...levels, "far"]) {
    const file = join(values.built, `${level}.glb`);
    if (level !== "far" || existsSync(file)) models.set(level, readFileSync(file));
  }
}
const order: Order = {
  limits: vehicle.limits,
  cameras: { ...vehicle.cameras, ...looks },
  views,
  levels,
  caster: models.has("far") ? "far" : undefined,
  crops,
  moves,
  light: values.light === "sun" ? "sun" : "studio",
  only: list(values.only),
  wire: list(values.wire),
  references: views.filter((view) => findPicture(values.ref, view) !== undefined),
  earlier: views.filter((view) => findPicture(earlier, view) !== undefined),
  isGrid: values.grid,
  isLit: values.lit,
  isBacks: values.backs,
  size: [width, height],
};

const built = await Bun.build({ entrypoints: [join(import.meta.dir, "page.ts")], target: "browser" });
const code = await built.outputs[0]?.text();
if (code === undefined) throw new Error(built.logs.join("\n"));

const out = join(values.out, values.tag);
mkdirSync(out, { recursive: true });
const browser = await openBrowser();
try {
  const page = await browser.newPage();
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  await page.route("**/*", (route) => {
    const [, folder = "", name = ""] = new URL(route.request().url()).pathname.split("/");
    const model = folder === "model" ? models.get(name) : undefined;
    if (model !== undefined) return route.fulfill({ body: Buffer.from(model), contentType: "model/gltf-binary" });
    const picture = findPicture(folder === "reference" ? values.ref : earlier, name);
    if (picture !== undefined) return route.fulfill({ path: picture });
    if (folder === "page.js") return route.fulfill({ body: code, contentType: "text/javascript" });
    return route.fulfill({
      body: "<!doctype html><link rel=icon href=data:,><script type=module src=/page.js></script>",
      contentType: "text/html",
    });
  });
  await page.goto("http://localhost/");
  await page.waitForFunction("window.isReady", undefined, { timeout: 20_000 }).catch(() => {
    throw new Error(problems.join("\n") || "The studio did not open");
  });
  const { files, counts } = await page.evaluate(
    (work) => (window as unknown as { shoot: (order: Order) => Promise<Shots> }).shoot(work),
    order,
  );
  for (const [name, bytes] of files) writeFileSync(join(out, name), new Uint8Array(bytes));
  for (const { level, triangles, draws } of counts) console.log(`${level}: ${triangles} triangles in ${draws} draws`);
  const sheets = files.map(([name]) => name).filter((name) => name.endsWith(".jpg"));
  console.log(sheets.map((name) => resolve(out, name)).join("\n"));
  if (problems.length > 0) console.log(problems.join("\n"));
} finally {
  await browser.close();
}

interface Shots {
  readonly files: readonly (readonly [name: string, bytes: number[]])[];
  readonly counts: readonly { readonly level: string; readonly triangles: number; readonly draws: number }[];
}

/**
 * Finds where the photos of a vehicle were taken from, and measures on them.
 *
 *   bun photos.ts pictures/photos.json [--out studio/]
 *     [--zoom 'side:900,500,300,200|…']                a corner of a photo, enlarged, with its pixels
 *     [--meet 'front34:470,568|side right:1079,396']   the place that two or more photos see
 *     [--on 'side right:870,190|x=0.17']               the place that one photo sees on a plane
 *     [--see 0.1,-0.5,0.8]                             the pixels of a place in every photo
 *
 * Alone it writes cameras.json beside photos.json, for the `cameras` of vehicle.json, and a picture of
 * each photo with its marks. The others use those cameras. Places are in the axes of the parts.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { openBrowser } from "./browser.ts";
import type { PhotoCamera } from "./vehicle.ts";
import { crossPlane, meet, see, solve } from "./solve.ts";
import type { Job } from "./solve.ts";
import { explain } from "./vehicle.ts";

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: {
    zoom: { type: "string" },
    meet: { type: "string" },
    on: { type: "string" },
    see: { type: "string" },
    out: { type: "string", default: "studio" },
    help: { type: "boolean", default: false },
  },
});
const [path] = positionals;
if (path === undefined || values.help) explain(import.meta.path);
const folder = dirname(resolve(path));
const job: Job = JSON.parse(readFileSync(path, "utf8"));
const solved = join(folder, "cameras.json");

const readCameras = (): Record<string, PhotoCamera> => {
  if (!existsSync(solved)) throw new Error("Run it alone first: it finds the cameras");
  return JSON.parse(readFileSync(solved, "utf8"));
};
const meters = (place: readonly number[]) =>
  place.map((value) => value.toFixed(3).padStart(7)).join("");
const photoOf = (where: string) => where.replace(/ right$/, "");
const readLooks = (text: string) =>
  text.split("|").map((item) => {
    const [name = "", pixel = ""] = item.split(":");
    return [name.trim(), pixel.split(",").map(Number)] as const;
  });

/** A corner of a photo and what is written on it: a cross for a place and a ring for its mark. */
interface Sheet {
  readonly photo: string;
  readonly box: readonly number[];
  readonly by: number;
  readonly hasRuler: boolean;
  readonly notes: readonly {
    readonly name: string;
    readonly mark: readonly number[];
    readonly place: readonly number[];
  }[];
}

/** Runs in the page. */
async function paint({ photo, box, by, hasRuler, notes }: Sheet): Promise<string> {
  const [left = 0, top = 0, width = 1, height = 1] = box;
  const file = await fetch(`/${encodeURIComponent(photo)}`);
  const picture = await createImageBitmap(await file.blob());
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: width * by, height: height * by });
  const pen = canvas.getContext("2d");
  if (pen === null) throw new Error("No canvas");
  pen.imageSmoothingQuality = "high";
  pen.drawImage(picture, left, top, width, height, 0, 0, canvas.width, canvas.height);
  pen.font = "600 13px ui-monospace, monospace";
  const write = (text: string, x: number, y: number, color: string) => {
    pen.strokeStyle = "#000c";
    pen.lineWidth = 3;
    pen.strokeText(text, x, y);
    pen.fillStyle = color;
    pen.fillText(text, x, y);
  };
  const step = [5, 10, 20, 50, 100].find((size) => size * by >= 60) ?? 200;
  const ticks = (from: number, length: number) =>
    Array.from(
      { length: Math.floor(length / step) + 1 },
      (_, at) => (Math.ceil(from / step) + at) * step,
    );
  if (hasRuler) {
    for (const x of ticks(left, width)) {
      pen.fillStyle = "#4fd8ff66";
      pen.fillRect((x - left) * by, 0, 1, canvas.height);
      write(String(x), (x - left) * by + 3, 12, "#a8ecff");
    }
    for (const y of ticks(top, height)) {
      pen.fillStyle = "#4fd8ff66";
      pen.fillRect(0, (y - top) * by, canvas.width, 1);
      write(String(y), 2, (y - top) * by - 3, "#a8ecff");
    }
  }
  const put = ([x = 0, y = 0]: readonly number[]) => [(x - left) * by, (y - top) * by] as const;
  for (const { name, mark, place } of notes) {
    const [x, y] = put(place);
    pen.fillStyle = "#39ff88";
    pen.fillRect(x - 6, y - 0.75, 12, 1.5);
    pen.fillRect(x - 0.75, y - 6, 1.5, 12);
    write(name, x + 8, y - 5, "#39ff88");
    pen.strokeStyle = "#ff5ca8";
    pen.lineWidth = 1.5;
    pen.beginPath();
    pen.arc(...put(mark), 7, 0, 7);
    pen.stroke();
  }
  return canvas.toDataURL("image/jpeg", 0.92);
}

async function draw(sheets: readonly (readonly [name: string, sheet: Sheet])[]): Promise<void> {
  const out = resolve(values.out, "photos");
  mkdirSync(out, { recursive: true });
  const browser = await openBrowser();
  try {
    const page = await browser.newPage();
    await page.route("**/*", (route) => {
      const photo = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
      const file = readdirSync(folder).find(
        (one) => !one.endsWith(".json") && one.slice(0, -extname(one).length) === photo,
      );
      return photo === "" || file === undefined
        ? route.fulfill({ body: "<!doctype html>", contentType: "text/html" })
        : route.fulfill({ path: join(folder, file) });
    });
    await page.goto("http://localhost/");
    for (const [name, sheet] of sheets) {
      const url = await page.evaluate(paint, sheet);
      writeFileSync(join(out, name), Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
      console.log(join(out, name));
    }
  } finally {
    await browser.close();
  }
}

if (values.zoom !== undefined) {
  await draw(
    readLooks(values.zoom).map(([photo, box], at) => {
      const by = 1200 / (box[2] ?? 1200);
      return [`zoom-${at + 1}.jpg`, { photo, box, by, hasRuler: true, notes: [] }];
    }),
  );
} else if (values.meet !== undefined) {
  const { at, gap } = meet(readCameras(), readLooks(values.meet));
  console.log(`${meters(at)}   the looks pass ${Math.round(gap * 1000)} mm from it`);
} else if (values.on !== undefined) {
  const [look = "", plane = ""] = values.on.split("|");
  const [[name, pixel] = ["", []]] = readLooks(look);
  const [axis = "", value = ""] = plane.split("=");
  const way = ({ x: 0, y: 1, z: 2 } as const)[axis.trim()];
  if (way === undefined) throw new Error("On which plane? --on 'side right:870,190|x=0.17'");
  console.log(meters(crossPlane(readCameras(), name, pixel, way, Number(value))));
} else if (values.see !== undefined) {
  const [x = 0, y = 0, z = 0] = values.see.split(",").map(Number);
  for (const [name, camera] of Object.entries(readCameras())) {
    const [left, right] = [x, -x].map((side) =>
      see(camera, [side, y, z]).map(Math.round).join(","),
    );
    console.log(`${name.padEnd(12)} left ${left}   right ${right}`);
  }
} else {
  const { cameras, places } = solve(job);
  writeFileSync(solved, `${JSON.stringify(cameras, null, 2)}\n`);
  for (const [name, { at, focal }] of Object.entries(cameras)) {
    const off = Object.values(places)
      .flatMap((place) => Object.entries(place.off))
      .flatMap(([where, pixels]) => (photoOf(where) === name ? [pixels] : []))
      .toSorted((a, b) => a - b);
    const usual = off[Math.floor(off.length / 2)] ?? 0;
    console.log(
      `${name.padEnd(12)} from${meters(at)}   lens ${Math.round(focal)} px   usually ${usual.toFixed(1)} px off`,
    );
  }
  console.log(
    "\nIts meters on the left side, the millimeters that it may be off, and the pixels of each mark",
  );
  for (const [name, { at, spread, off }] of Object.entries(places)) {
    const doubt = spread.map((value) => `±${Math.round(value * 1000)}`).join(" ");
    const marks = Object.entries(off).map(([where, pixels]) => {
      const limit = Math.max(...(job.photos[photoOf(where)]?.size ?? [])) * 0.008;
      return `${where} ${pixels.toFixed(1)}${pixels > limit ? " LOOK AGAIN" : ""}`;
    });
    console.log(
      `${name.padEnd(18)}${meters(at)}   ${(job.points[name]?.isKnown ? "known" : doubt).padEnd(14)} ${marks.join(" · ")}`,
    );
  }
  await draw(
    Object.entries(cameras).map(([photo, camera]) => {
      const [width = 1, height = 1] = camera.size;
      const notes = Object.entries(job.points).flatMap(([name, { seen }]) =>
        Object.entries(seen).flatMap(([where, mark]) => {
          if (photoOf(where) !== photo) return [];
          const [x = 0, y = 0, z = 0] = places[name]?.at ?? [];
          return [{ name, mark, place: see(camera, [where === photo ? x : -x, y, z]) }];
        }),
      );
      const by = Math.max(1, 1200 / width);
      return [
        `marks-${photo}.jpg`,
        { photo, box: [0, 0, width, height], by, hasRuler: false, notes },
      ];
    }),
  );
}

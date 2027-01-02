/**
 * Writes what the game loads: one file for each level of a vehicle.
 *
 *   bun build.ts <vehicle/> [--out build/]
 *
 * It builds the parts once, leaves out the faces that nobody can see, darkens the corners where
 * little light comes in, and takes out triangles until each level fits in its budget.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { brotliCompressSync } from "node:zlib";
import { parseArgs } from "node:util";
import { finish, io } from "./pack.ts";
import { explain, readVehicle, shape } from "./vehicle.ts";

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: { out: { type: "string", default: "build" }, help: { type: "boolean", default: false } },
});
const [path] = positionals;
if (path === undefined || values.help) explain(import.meta.path);
const vehicle = readVehicle(path);
const { glb, report } = await shape(vehicle);
for (const text of [...(report.warnings ?? []), ...(report.log ?? [])]) console.log(text);
mkdirSync(values.out, { recursive: true });
for (const [name, { file, moved }] of await finish(glb, vehicle)) {
  writeFileSync(join(values.out, `${name}.glb`), file);
  const faces = (await io.readBinary(file))
    .getRoot()
    .listNodes()
    .flatMap((node) => node.getMesh()?.listPrimitives() ?? []);
  const triangles = faces.reduce((sum, face) => sum + (face.getIndices()?.getCount() ?? 0) / 3, 0);
  const sizes = [file.length, brotliCompressSync(file).length].map((bytes) => `${Math.round(bytes / 1000)} KB`);
  const error = `its surfaces moved up to ${(moved * 1000).toFixed(1)} mm`;
  console.log(`${name.padEnd(8)}${triangles} triangles in ${faces.length} draws, ${sizes.join(", compressed ")}, ${error}`);
}
console.log(resolve(values.out));
